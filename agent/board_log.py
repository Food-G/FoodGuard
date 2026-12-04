"""
작업 보드 대화 기록: Claude Code 에 쓴 프롬프트와 Claude 의 답변을 로컬에 쌓았다가 보드에 올린다.

Claude Code 훅(.claude/settings.json)이 부른다. 이 PC 에서 `on` 을 한 번 해야 기록한다 (기본은 꺼짐).

    python agent/board_log.py on [이름] | off  이 PC 에서 기록 켜기·끄기 (이름: 보드에 보일 작성자, 없으면 git user.name)
    python agent/board_log.py card y8 | off   지금 작업 중인 카드 정하기 (프롬프트에 [y8] 이 있으면 그 카드가 우선)
    python agent/board_log.py prompt          UserPromptSubmit 훅 (stdin: 훅 JSON)
    python agent/board_log.py stop            Stop 훅 (stdin: 훅 JSON)
    python agent/board_log.py pending         아직 안 올린 대화 (JSON). 올리기는 /board-log 스킬이 한다
    python agent/board_log.py mark <id>...    올린 대화 표시
    python agent/board_log.py day [YYYY-MM-DD] 그날 대화 전부 (회고 재료, /retro 스킬이 쓴다)

기록 위치: .claude/board-log/ (git 에 올리지 않음). 비밀값처럼 보이는 문자열은 가려서 저장한다.
훅에서 무슨 일이 나도 Claude Code 작업을 막지 않도록 오류는 삼키고 0 으로 끝낸다.
"""
import json
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOG_DIR = ROOT / ".claude" / "board-log"
TURNS = LOG_DIR / "turns.jsonl"
STATE = LOG_DIR / "state.json"
ON_FLAG = LOG_DIR / "ON"

PROMPT_MAX, RESPONSE_MAX, FILES_MAX = 2000, 6000, 30
CARD_TAG = re.compile(r"\[#?([a-z]{1,2}(?:\d{1,3}[a-z]?|x))\]")  # [y8] [t5] [hs1] [y3b] [jx]

SECRET_PATTERNS = [
    (re.compile(r"(?i)\b(password|passwd|pwd|secret|token|api[_-]?key|jwt[_-]?secret|db[_-]?password|internal[_-]?api[_-]?key|kma[_-]?api[_-]?key)(\s*[:=]\s*)\S+"), r"\1\2[가림]"),
    (re.compile(r"eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{4,}"), "[가림:JWT]"),
    (re.compile(r"\b(sk-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,})"), "[가림:키]"),
    (re.compile(r"(mysql(\+\w+)?|postgres(ql)?|mongodb(\+srv)?)://\S+"), r"\1://[가림]"),
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----"), "[가림:개인키]"),
]
LONG_TOKEN = re.compile(r"[A-Za-z0-9+/=_-]{40,}")


def redact(text: str) -> str:
    for pat, rep in SECRET_PATTERNS:
        text = pat.sub(rep, text)
    # 대소문자·숫자가 섞인 40자 이상 덩어리는 키로 본다 (커밋 해시처럼 16진수만이면 그대로)
    def long_token(m):
        s = m.group(0)
        if re.fullmatch(r"[0-9a-f]+", s):
            return s
        return "[가림]" if re.search(r"[a-z]", s) and re.search(r"[A-Z]", s) and re.search(r"\d", s) else s
    return LONG_TOKEN.sub(long_token, text)


def now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def git(*args: str, strip: bool = True) -> str:
    r = subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True, text=True, encoding="utf-8", errors="replace")
    return r.stdout.strip() if strip else r.stdout


def status_lines() -> list:
    # 앞 두 글자가 상태 코드라 앞뒤 공백을 지우면 경로가 잘린다
    return [l for l in git("status", "--porcelain", strip=False).splitlines() if len(l) > 3]


def load_state() -> dict:
    try:
        return json.loads(STATE.read_text(encoding="utf-8"))
    except Exception:
        return {"card": None, "uploaded": []}


def save_state(state: dict) -> None:
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    STATE.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")


def load_turns() -> list:
    if not TURNS.exists():
        return []
    out = []
    for line in TURNS.read_text(encoding="utf-8").splitlines():
        try:
            out.append(json.loads(line))
        except Exception:
            pass
    return out


def save_turns(turns: list) -> None:
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    TURNS.write_text("".join(json.dumps(t, ensure_ascii=False) + "\n" for t in turns), encoding="utf-8")


def read_hook_input() -> dict:
    try:
        return json.loads(sys.stdin.buffer.read().decode("utf-8", "replace") or "{}")
    except Exception:
        return {}


def on_prompt() -> None:
    if not ON_FLAG.exists():
        return
    data = read_hook_input()
    prompt = (data.get("prompt") or "").strip()
    session = data.get("session_id") or ""
    if not prompt or not session:
        return
    tags = CARD_TAG.findall(prompt.lower())
    state = load_state()
    turns = load_turns()
    n = sum(1 for t in turns if t["session"] == session) + 1
    turns.append({
        "id": f"{session[:8]}-{n}",
        "session": session,
        "at": now(),
        "lane": git("branch", "--show-current") or "?",
        "author": state.get("author") or git("config", "user.name") or "",
        "card": tags[0] if tags else state.get("card"),
        "prompt": redact(prompt)[:PROMPT_MAX],
        "head": git("rev-parse", "HEAD"),
        "status": status_lines(),  # 답변 뒤와 비교해 이번 대화에서 바뀐 파일만 남긴다
    })
    save_turns(turns)


def last_response(transcript: Path) -> str:
    """대화 기록에서 마지막 실제 프롬프트 뒤에 나온 Claude 답변 텍스트 (하위 에이전트 대화는 제외)."""
    lines = transcript.read_text(encoding="utf-8", errors="replace").splitlines()
    texts = []
    for line in reversed(lines):
        try:
            d = json.loads(line)
        except Exception:
            continue
        if d.get("isSidechain"):
            continue
        content = (d.get("message") or {}).get("content")
        if d.get("type") == "user" and (isinstance(content, str) or (isinstance(content, list) and any(c.get("type") == "text" for c in content))):
            break  # 이 답변을 부른 프롬프트
        if d.get("type") == "assistant" and isinstance(content, list):
            for c in reversed(content):
                if c.get("type") == "text":
                    texts.append(c.get("text", ""))
                # 데스크톱 앱은 답을 마무리 상자(wrap_up)의 요약·질문으로만 끝내기도 한다
                elif c.get("type") == "tool_use" and str(c.get("name", "")).endswith("wrap_up"):
                    inp = c.get("input") or {}
                    box = " ".join(x for x in (inp.get("recap"), inp.get("ask")) if x)
                    if box:
                        texts.append("[요약] " + box)
    return "\n\n".join(t.strip() for t in reversed(texts) if t.strip())


def on_stop() -> None:
    if not ON_FLAG.exists():
        return
    data = read_hook_input()
    session = data.get("session_id") or ""
    turns = load_turns()
    turn = next((t for t in reversed(turns) if t["session"] == session and "respondedAt" not in t), None)
    if not turn:
        return
    response = ""
    if data.get("transcript_path"):
        try:
            response = last_response(Path(data["transcript_path"]))
        except Exception:
            response = ""
    # 이 대화 동안 생긴 커밋과 바뀐 파일
    commits = []
    if turn.get("head"):
        for line in git("log", "--format=%H%x1f%s", f"{turn['head']}..HEAD").splitlines():
            h, _, s = line.partition("\x1f")
            commits.append({"hash": h, "msg": s})
    files = set(git("diff", "--name-only", turn["head"], "HEAD").splitlines()) if turn.get("head") and commits else set()
    before = set(turn.get("status") or [])
    files |= {l[3:] for l in status_lines() if l not in before}
    turn.update({
        "respondedAt": now(),
        "response": redact(response)[:RESPONSE_MAX],
        "commits": commits,
        "files": sorted(f for f in files if f)[:FILES_MAX],
    })
    save_turns(turns)


def pending() -> None:
    """올릴 대화: 답변이 끝났거나, 답이 없이 1시간 넘게 지난 것 (중단된 대화)."""
    state = load_state()
    done = set(state.get("uploaded", []))
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    out = [t for t in load_turns() if t["id"] not in done and ("respondedAt" in t or t["at"] < cutoff)]
    for t in out:
        t.pop("head", None)
        t.pop("status", None)
    print(json.dumps(out, ensure_ascii=False, indent=1))


def day(date: str) -> None:
    """회고 재료: 그날(UTC 아님, 이 PC 시간대 기준) 대화 전부 — 올린 것도 포함, 답변 원문까지."""
    out = []
    for t in load_turns():
        local = datetime.strptime(t["at"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc).astimezone()
        if local.strftime("%Y-%m-%d") == date:
            t.pop("head", None)
            t.pop("status", None)
            out.append(t)
    print(json.dumps(out, ensure_ascii=False, indent=1))


def main() -> None:
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    args = sys.argv[2:]
    if cmd == "on":
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        ON_FLAG.write_text(now(), encoding="utf-8")
        state = load_state()
        if args:
            state["author"] = " ".join(args)
            save_state(state)
        who = state.get("author") or git("config", "user.name")
        print(f"대화 기록 켬 (.claude/board-log) · 이름: {who or '없음 — on <이름> 으로 정하세요'}")
    elif cmd == "off":
        ON_FLAG.unlink(missing_ok=True)
        print("대화 기록 끔 (이미 쌓인 기록은 남아 있음)")
    elif cmd == "card":
        state = load_state()
        state["card"] = None if not args or args[0] == "off" else args[0].lower()
        save_state(state)
        print(f"지금 카드: {state['card'] or '없음 (레인 대화로 기록)'}")
    elif cmd == "prompt":
        on_prompt()
    elif cmd == "stop":
        on_stop()
    elif cmd == "pending":
        pending()
    elif cmd == "day":
        day(args[0] if args else datetime.now().strftime("%Y-%m-%d"))
    elif cmd == "mark":
        state = load_state()
        state["uploaded"] = sorted(set(state.get("uploaded", [])) | set(args))
        save_state(state)
        print(f"올림 표시 {len(args)}개")
    else:
        print(__doc__)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # 훅은 작업을 막지 않는다
        if sys.argv[1:2] and sys.argv[1] in ("prompt", "stop"):
            sys.exit(0)
        raise
