"""
작업 보드 동기화 계획 만들기 (읽기 전용: git 만 읽고 결과를 JSON 으로 출력한다).

보드(https://claude.ai/artifact/RNRMZgYC3tG78Lc5HJWw81)의 카드 데이터를 내려받은 폴더와
브랜치(dev·jihwan·hyeon·junho·jhy)의 커밋을 비교해, 카드에 붙일 커밋과 바꿀 상태, 카드 번호가 없는
커밋(새 카드 후보)을 알려 준다. 보드에 쓰는 일은 이 결과를 보고 Claude 가 ArtifactData 로 한다.

    git fetch origin
    python agent/board_sync.py --nodes <ArtifactData list out_dir>/nodes [--since 2026-11-01]

카드 연결 규칙: 카드 번호를 커밋 메시지(제목·본문)에 [y5] 처럼 쓰거나, 브랜치 이름에 넣거나(jhy/y5-xxx),
PR 제목에 [y5] 를 쓴다 (PR 제목은 GitHub 병합 커밋 본문에서 읽는다).
커밋 단계: pr(PR 번호), merged(dev 에 들어감), deployed(서버 커밋에 포함, --server-commit 줄 때).
상태 규칙: 새 커밋이 붙을 때만 바꾼다. dev 에 들어간 커밋이 있으면 완료, 아니면 할 일 → 진행 중.
재작업·막힘 카드는 상태를 바꾸지 않고 커밋만 붙인다. 단계만 바뀐 카드는 상태를 그대로 둔다.
출력: {changes: {카드: {commits(새 전체 목록), added, status}}, untagged, summary}
"""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

# 커밋의 "브랜치"는 이 순서로 처음 닿는 브랜치 (배포 브랜치 dev 먼저, 통합본 jhy 는 마지막)
BRANCHES = ["dev", "jihwan", "hyeon", "junho", "jhy"]
DEPLOY = "dev"
TAG = re.compile(r"\[#?([A-Za-z][A-Za-z0-9]{0,23})\]")


def git(*args: str) -> str:
    return subprocess.run(["git", *args], capture_output=True, text=True, encoding="utf-8", check=True).stdout


def load_cards(nodes_dir: Path) -> dict:
    cards = {}
    for f in nodes_dir.glob("*.json"):
        doc = json.loads(f.read_text(encoding="utf-8"))
        cards[f.stem] = doc.get("data", doc)  # 파일이 {id, data, version} 이든 본문만이든
    return cards


DEPLOY_FILES = ["docker-compose.yml", "frontend/Dockerfile", "frontend/nginx.conf", "backend/Dockerfile", "ai-service/Dockerfile"]


def summary(server_commit: str | None) -> dict:
    """보드 위쪽 상태 막대용: 배포 브랜치와 서버, 브랜치별 배포 브랜치와의 차이·경고 (보드 meta/branches 문서)."""
    def last(ref):
        h, a, d, s = git("log", "-1", "--format=%h%x1f%an%x1f%ad%x1f%s", "--date=format:%m-%d %H:%M", ref).strip().split("\x1f", 3)
        return {"hash": h, "author": a, "date": d, "msg": s}
    head = f"origin/{DEPLOY}"
    deploy = {"branch": DEPLOY, "head": last(head)}
    if server_commit:
        deploy["server"] = server_commit[:7]
        deploy["undeployed"] = int(git("rev-list", "--count", f"{server_commit}..{head}").strip() or 0)
    deploy_files = set(git("ls-tree", "-r", "--name-only", head).split())
    rows = []
    for b in BRANCHES:
        if b == DEPLOY:
            continue
        ref = f"origin/{b}"
        warn = [f"배포 파일 없음: {f}" for f in DEPLOY_FILES if f in deploy_files and git("ls-tree", "--name-only", ref, f).strip() == ""]
        gone = [l for l in git("diff", "--name-status", "--diff-filter=D", f"{head}...{ref}").splitlines() if l]
        if len(gone) >= 10:
            warn.append(f"{DEPLOY} 대비 지운 파일 {len(gone)}개")
        rows.append({"name": b, "ahead": int(git("rev-list", "--count", f"{head}..{ref}").strip()),
                     "behind": int(git("rev-list", "--count", f"{ref}..{head}").strip()), "last": last(ref), "warn": warn})
    return {"deploy": deploy, "branches": rows}


MERGE_PR = re.compile(r"^Merge pull request #(\d+) from ")


def branch_tags(name: str, cards: dict) -> list:
    """브랜치 이름의 카드 번호: jhy/y8-board, y8_fix, feature/t5 처럼 / _ - 로 구분된 조각."""
    return [p for p in re.split(r"[/_-]", name.lower()) if p in cards]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--nodes", help="보드 nodes 를 내려받은 폴더 (문서 하나당 <카드번호>.json). 있으면 카드별 변경(changes)까지 계산")
    ap.add_argument("--ids", help="보드 카드 번호 목록 (쉼표). 폴더 없이 tagged·stages 만 낼 때")
    ap.add_argument("--since", default="2026-10-01", help="이 날짜 이후 커밋만 본다")
    ap.add_argument("--server-commit", help="배포 서버가 돌리는 커밋 (서버에서 git rev-parse HEAD). 주면 미배포 수와 커밋별 배포 여부를 낸다")
    args = ap.parse_args()

    cards = load_cards(Path(args.nodes)) if args.nodes else {}
    for i in (args.ids or "").split(","):
        if i.strip():
            cards.setdefault(i.strip().lower(), {})
    # PR 머리 커밋 (refs/pull/N/head): 열린 PR 의 커밋도 PR 번호로 보이게
    subprocess.run(["git", "fetch", "-q", "origin", "+refs/pull/*/head:refs/remotes/origin/pr/*"], capture_output=True)
    reach = {b: set(git("rev-list", f"origin/{b}").split()) for b in BRANCHES}
    deployed = set(git("rev-list", args.server_commit).split()) if args.server_commit else set()
    pr_of = {}
    for ref in git("for-each-ref", "--format=%(refname:short)", "refs/remotes/origin/pr").split():
        n = ref.rsplit("/", 1)[-1]
        for h in git("rev-list", ref, f"^origin/{DEPLOY}", f"--since={args.since}").split():
            pr_of.setdefault(h, int(n))

    # 카드 번호 출처 ①커밋 메시지 전체(제목+본문) ②브랜치 이름 ③PR 제목(GitHub 병합 커밋 본문)
    commits, tags = {}, {}
    for b in BRANCHES:
        out = git("log", f"origin/{b}", f"--since={args.since}", "--format=%H%x1f%P%x1f%an%x1f%ad%x1f%s%x1f%B%x1e", "--date=short")
        for rec in out.split("\x1e"):
            if not rec.strip():
                continue
            h, parents, author, date, subject, body = rec.strip("\n").split("\x1f", 5)
            parents = parents.split()
            m = MERGE_PR.match(subject)
            if len(parents) > 1:
                if m:  # PR 병합: 본문 첫 줄이 PR 제목. 그 PR 로 들어온 커밋에 번호·PR 을 붙인다
                    ids = [i for i in TAG.findall(body) if i in cards]
                    for ph in git("rev-list", f"{parents[0]}..{parents[1]}").split():
                        pr_of.setdefault(ph, int(m.group(1)))
                        tags.setdefault(ph, set()).update(ids)
                continue
            if h in commits:
                continue
            origin = next(x for x in BRANCHES if h in reach[x])
            commits[h] = {"hash": h, "msg": subject, "author": author, "date": date, "branch": origin}
            tags.setdefault(h, set()).update(i for i in TAG.findall(subject + "\n" + body) if i in cards)
    for ref in git("for-each-ref", "--format=%(refname:short)", "refs/remotes/origin").split():
        ids = branch_tags(ref.split("/", 1)[-1], cards)
        if ids:
            for h in git("rev-list", ref, f"^origin/{DEPLOY}", f"--since={args.since}").split():
                tags.setdefault(h, set()).update(ids)

    def stage(c: dict) -> dict:
        full = c["hash"]
        c = dict(c)
        c["merged"] = full in reach[DEPLOY]          # dev(배포 브랜치)에 들어감
        if args.server_commit:
            c["deployed"] = full in deployed         # 서버에 배포됨
        if full in pr_of:
            c["pr"] = pr_of[full]
        return c

    # 카드마다 커밋 목록을 다시 만든다: 기존 커밋은 단계만 갱신(짧은 해시도 찾음), 새로 붙는 커밋 추가
    changes, untagged = {}, {}
    full_of = {h[:7]: h for h in commits}
    for h, c in commits.items():
        if not tags.get(h):
            untagged.setdefault(c["branch"], []).append({k: c[k] for k in ("hash", "msg", "author", "date")})
    for cid, card in cards.items():
        old = card.get("commits") or []
        have = {full_of.get(str(x.get("hash", ""))[:7], x.get("hash")) for x in old}
        new_list, added = [], []
        for x in old:
            full = full_of.get(str(x.get("hash", ""))[:7])
            new_list.append({**x, **{k: v for k, v in stage(commits[full]).items() if k in ("merged", "deployed", "pr")}} if full else x)
        for h in sorted((h for h, t in tags.items() if cid in t and h in commits and h not in have), key=lambda h: commits[h]["date"]):
            new_list.append(stage(commits[h]))
            added.append(h[:7])
        if new_list == old:
            continue
        status = None
        cur = card.get("status", "todo")
        # 상태는 새 커밋이 붙을 때만 바꾼다 (사람이 정한 상태를 단계 갱신으로 덮지 않음)
        if added and cur not in ("rework", "blocked"):
            if any(x.get("merged") for x in new_list):
                status = "done"
            elif cur == "todo":
                status = "doing"
            status = status if status != cur else None
        changes[cid] = {"commits": new_list, "added": added, "status": status}

    # tagged: 카드별로 붙어야 할 커밋 전체 (보드와 비교해 없는 것만 추가)
    tagged = {}
    for h in sorted(commits, key=lambda h: commits[h]["date"]):
        for cid in sorted(tags.get(h, ())):
            c = stage(commits[h])
            tagged.setdefault(cid, []).append({k: c[k] for k in ("hash", "msg", "author", "date", "branch", "merged", "deployed", "pr") if k in c})
    # stages: 커밋(앞 7자리)별 단계 — 보드 meta/stages 문서. P<번호>=PR, M=dev 반영, D=서버 배포
    stages = {}
    for h in commits:
        c = stage(commits[h])
        flags = ([f"P{c['pr']}"] if "pr" in c else []) + (["M"] if c["merged"] else []) + (["D"] if c.get("deployed") else [])
        if flags:
            stages[h[:7]] = ",".join(flags)

    out = {"tagged": tagged, "untagged": untagged, "stages": stages, "summary": summary(args.server_commit)}
    if args.nodes:
        out["changes"] = changes
    json.dump(out, sys.stdout, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
