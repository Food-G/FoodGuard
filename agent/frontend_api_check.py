"""
프론트가 부르는 API 가 백엔드에 있는지 대조한다 (다른 브랜치 화면을 가져올 때 먼저 돌린다).

    python agent/frontend_api_check.py <frontend/src 폴더> <backend/src/main/java 폴더>

다른 브랜치의 프론트를 지금 백엔드와 대조하려면 그 브랜치 소스를 임시 폴더로 꺼낸다:
    git archive origin/jihwan frontend/src | tar -x -C <임시폴더>
    python agent/frontend_api_check.py <임시폴더>/frontend/src backend/src/main/java

출력: 백엔드에 없는 호출(MISSING), 경로 변수 자리에 글자가 들어가 우연히 맞았을 수 있는 호출(CHECK).
2026-11-27 junho 프론트를 dev 에 맞출 때 쓴 방식 (docs/decisions/0001).
"""
import re
import sys
from pathlib import Path


def template_to_path(s: str) -> str:
    """`/a/${id}/b${qs({ x })}` → `/a/X/b` (중괄호가 겹쳐도 처리, 쿼리 문자열은 버림)."""
    out, i = [], 0
    while i < len(s):
        if s.startswith("${", i):
            depth, j = 1, i + 2
            while j < len(s) and depth:
                depth += {"{": 1, "}": -1}.get(s[j], 0)
                j += 1
            out.append("X")
            i = j
        else:
            out.append(s[i])
            i += 1
    p = "".join(out).split("?")[0]
    # `/proposals${qs(...)}` 처럼 경로 끝에 붙은 변수는 쿼리라서 버린다
    return re.sub(r"(?<=[^/])X$", "", p)


def backend_maps(root: Path) -> list:
    maps = []
    for f in root.rglob("*Controller.java"):
        t = f.read_text(encoding="utf-8")
        base = re.search(r'@RequestMapping\(\s*(?:value\s*=\s*)?"([^"]*)"', t)
        base = base.group(1) if base else ""
        for m in re.finditer(r'@(Get|Post|Put|Delete|Patch)Mapping(?:\(\s*(?:value\s*=\s*|path\s*=\s*)?\{?"([^"]*)"[^)]*\))?', t):
            p = (base + (m.group(2) or "")).replace("/api", "", 1)
            maps.append((m.group(1).upper(), p.rstrip("/") or "/"))
    return maps


def match(path: str, pattern: str) -> str:
    """'' = 안 맞음, 'ok' = 맞음, 'param' = 경로 변수 자리에 글자(X 가 아닌)가 들어가 맞음."""
    a, b = path.strip("/").split("/"), pattern.strip("/").split("/")
    if len(a) != len(b):
        return ""
    loose = False
    for x, y in zip(a, b):
        if y.startswith("{"):
            if x != "X":
                loose = True
        elif x != y:
            return ""
    return "param" if loose else "ok"


def main() -> None:
    fe, be = Path(sys.argv[1]), Path(sys.argv[2])
    maps = backend_maps(be)
    seen, missing, check = set(), [], []
    for f in sorted(list(fe.rglob("*.ts")) + list(fe.rglob("*.tsx"))):
        t = f.read_text(encoding="utf-8")
        for m in re.finditer(r"api\.(get|post|put|delete|patch)\(\s*(`[^`]*`|'[^']*'|\"[^\"]*\")", t):
            meth, path = m.group(1).upper(), template_to_path(m.group(2)[1:-1])
            if (meth, path) in seen:
                continue
            seen.add((meth, path))
            results = [match(path, p) for mm, p in maps if mm == meth]
            src = f.relative_to(fe).as_posix()
            if "ok" in results:
                continue
            (check if "param" in results else missing).append(f"{meth} {path}  ({src})")
    for x in missing:
        print("MISSING", x)
    for x in check:
        print("CHECK  ", x)
    print(f"호출 {len(seen)}개 · 없음 {len(missing)} · 확인 필요 {len(check)}")


if __name__ == "__main__":
    main()
