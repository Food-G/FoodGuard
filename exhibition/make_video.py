"""캡스톤 전시 영상 만들기: 장면별 내레이션(edge-tts) + 화면 녹화(Playwright CDP screencast) → ffmpeg 로 합치기.

    python make_video.py <자격증명 json> [--only 장면이름,...] [--assemble]

자격증명 json: {"owner": {"email","password"}, "hq": {...}} (시연 계정, 출력하지 않는다)
"""
import asyncio, json, os, re, subprocess, sys, time, base64, shutil
import edge_tts, imageio_ffmpeg
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.join(HERE, 'build')
FF = imageio_ffmpeg.get_ffmpeg_exe()
APP = 'http://localhost:5173'
VOICE, RATE = 'ko-KR-SunHiNeural', '+6%'
W, H = 1920, 1080
GAP = 0.35          # 문장 사이
LEAD, TAIL = 0.6, 0.9

OVERLAY = r"""
(() => {
  const css = `#__cap{position:fixed;left:50%;bottom:44px;transform:translateX(-50%);max-width:1560px;padding:14px 30px;border-radius:16px;
    background:rgba(17,24,39,.84);color:#fff;font:700 33px/1.45 'Pretendard','Malgun Gothic',sans-serif;text-align:center;z-index:2147483647;
    pointer-events:none;letter-spacing:-0.01em;word-break:keep-all;box-shadow:0 8px 30px rgba(0,0,0,.25)}
    #__cap:empty{display:none}
    #__cur{position:fixed;left:-100px;top:-100px;width:30px;height:30px;z-index:2147483647;pointer-events:none;transition:transform .08s}
    #__cur.down{transform:scale(.85)}
    .__ripple{position:fixed;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;border:3px solid rgba(29,158,117,.9);
      z-index:2147483646;pointer-events:none;animation:__rp .5s ease-out forwards}
    @keyframes __rp{from{transform:scale(.3);opacity:1}to{transform:scale(1.5);opacity:0}}`;
  const mount = () => {
    if (!document.body || document.getElementById('__cap')) return;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const cap = document.createElement('div'); cap.id = '__cap'; cap.textContent = sessionStorage.getItem('__cap') || '';
    document.body.appendChild(cap);
    const cur = document.createElement('div'); cur.id = '__cur';
    cur.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M4 2l16 9.5-7 1.6L9.6 20z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    const p = JSON.parse(sessionStorage.getItem('__cur') || 'null');
    if (p) { cur.style.left = p[0] + 'px'; cur.style.top = p[1] + 'px'; }
    document.body.appendChild(cur);
  };
  window.__setCap = (t) => { sessionStorage.setItem('__cap', t); mount(); document.getElementById('__cap').textContent = t; };
  document.addEventListener('mousemove', (e) => {
    mount(); const c = document.getElementById('__cur'); c.style.left = (e.clientX - 3) + 'px'; c.style.top = (e.clientY - 2) + 'px';
    sessionStorage.setItem('__cur', JSON.stringify([e.clientX - 3, e.clientY - 2]));
  }, true);
  document.addEventListener('mousedown', (e) => {
    mount(); document.getElementById('__cur').classList.add('down');
    const r = document.createElement('div'); r.className = '__ripple'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
    document.body.appendChild(r); setTimeout(() => r.remove(), 600);
  }, true);
  document.addEventListener('mouseup', () => document.getElementById('__cur')?.classList.remove('down'), true);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
"""


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace')
    if r.returncode:
        print(r.stderr[-2000:]); raise SystemExit('ffmpeg 실패')
    return r


def duration(path):
    r = subprocess.run([FF, '-i', path], capture_output=True, text=True, encoding='utf-8', errors='replace')
    h, m, s = re.search(r'Duration: (\d+):(\d+):([\d.]+)', r.stderr).groups()
    return int(h) * 3600 + int(m) * 60 + float(s)


async def _tts(text, path):
    await edge_tts.Communicate(text, VOICE, rate=RATE).save(path)


def tts(scene, i, text):
    d = os.path.join(WORK, 'audio'); os.makedirs(d, exist_ok=True)
    path = os.path.join(d, f'{scene}_{i}.mp3')
    stamp = path + '.txt'
    if not (os.path.exists(path) and os.path.exists(stamp) and open(stamp, encoding='utf-8').read() == text):
        # Playwright 동기 API 가 이벤트 루프를 쓰고 있어 별도 스레드에서 돌린다
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(1) as ex: ex.submit(asyncio.run, _tts(text, path)).result()
        open(stamp, 'w', encoding='utf-8').write(text)
    return path, duration(path)


class Recorder:
    """CDP screencast 로 프레임(JPEG)과 시각을 모은다. 화면이 바뀔 때만 프레임이 오므로 마지막 프레임을 늘려 쓴다."""
    def __init__(self, page):
        self.page, self.frames = page, []
        self.cdp = page.context.new_cdp_session(page)
        self.cdp.on('Page.screencastFrame', self._frame)

    def _frame(self, p):
        self.frames.append((p['metadata']['timestamp'], p['data']))
        try: self.cdp.send('Page.screencastFrameAck', {'sessionId': p['sessionId']})
        except Exception: pass

    def start(self):
        self.frames = []
        self.cdp.send('Page.startScreencast', {'format': 'jpeg', 'quality': 92, 'maxWidth': W, 'maxHeight': H, 'everyNthFrame': 1})
        self.page.wait_for_timeout(400)
        self.t0 = time.time()

    def stop(self):
        self.page.wait_for_timeout(200)
        self.t1 = time.time()
        self.cdp.send('Page.stopScreencast')
        return self.t1 - self.t0

    def write(self, out_dir):
        shutil.rmtree(out_dir, ignore_errors=True); os.makedirs(out_dir)
        fr = sorted(self.frames)
        keep = [f for f in fr if f[0] <= self.t0]
        seq = ([keep[-1]] if keep else []) + [f for f in fr if self.t0 < f[0] <= self.t1]
        lines = []
        for k, (t, data) in enumerate(seq):
            fn = os.path.join(out_dir, f'{k:05d}.jpg')
            open(fn, 'wb').write(base64.b64decode(data))
            start = max(t, self.t0)
            end = seq[k + 1][0] if k + 1 < len(seq) else self.t1
            lines.append(f"file '{fn.replace(os.sep, '/')}'\nduration {max(end - start, 0.001):.4f}")
        lines.append(f"file '{os.path.join(out_dir, f'{len(seq) - 1:05d}.jpg').replace(os.sep, '/')}'")
        lst = os.path.join(out_dir, 'list.txt')
        open(lst, 'w', encoding='utf-8').write('\n'.join(lines))
        return lst


def smooth_move(page, x, y, steps=28):
    page.mouse.move(x, y, steps=steps)


def center(page, loc):
    loc.scroll_into_view_if_needed(timeout=5000)
    b = loc.bounding_box()
    return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2


def hover(page, loc, steps=28):
    x, y = center(page, loc); smooth_move(page, x, y, steps)


def click(page, loc, steps=28):
    hover(page, loc, steps); page.wait_for_timeout(250); page.mouse.down(); page.mouse.up()
    page.wait_for_timeout(150)


def scroll(page, dy, steps=10):
    for _ in range(steps):
        page.mouse.wheel(0, dy / steps); page.wait_for_timeout(35)


def set_cap(page, text):
    page.evaluate('t => window.__setCap && window.__setCap(t)', text)


def record_scene(page, name, lines, setup=None):
    """lines: [(tts 문장, 자막, 동작 함수 또는 None)]"""
    if setup: setup(page)
    page.wait_for_timeout(300)
    set_cap(page, '')
    rec = Recorder(page); rec.start()
    placed = []
    page.wait_for_timeout(int(LEAD * 1000))
    for i, (say, cap, act) in enumerate(lines):
        path, dur = tts(name, i, say)
        t = time.time() - rec.t0
        placed.append((path, t)); set_cap(page, cap)
        if act: act(page)
        left = (t + dur + GAP) - (time.time() - rec.t0)
        if left > 0: page.wait_for_timeout(int(left * 1000))
    set_cap(page, '')
    page.wait_for_timeout(int(TAIL * 1000))
    total = rec.stop()
    lst = rec.write(os.path.join(WORK, 'frames', name))
    encode(name, lst, placed, total)
    print(f'{name}: {total:.1f}초')


def encode(name, lst, placed, total):
    out = os.path.join(WORK, 'clips', f'{name}.mp4'); os.makedirs(os.path.dirname(out), exist_ok=True)
    cmd = [FF, '-y', '-f', 'concat', '-safe', '0', '-i', lst]
    for p, _ in placed: cmd += ['-i', p]
    mix = ''.join(f'[{k + 1}:a]adelay={int(t * 1000)}:all=1,aresample=48000[a{k}];' for k, (_, t) in enumerate(placed))
    mix += ''.join(f'[a{k}]' for k in range(len(placed))) + f'amix=inputs={len(placed)}:normalize=0,apad[aout]'
    fade = f'fade=t=in:st=0:d=0.35,fade=t=out:st={max(total - 0.4, 0):.2f}:d=0.4'
    cmd += ['-filter_complex', f'[0:v]scale={W}:{H},fps=30,format=yuv420p,{fade}[v];{mix}', '-map', '[v]', '-map', '[aout]',
            '-t', f'{total:.3f}', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', out]
    run(cmd)


def login(browser, who, cred):
    ctx = browser.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1, locale='ko-KR')
    ctx.add_init_script(OVERLAY)
    pg = ctx.new_page()
    pg.goto(APP + '/login'); pg.wait_for_load_state('networkidle')
    pg.fill('input[type=email]', cred[who]['email']); pg.fill('input[type=password]', cred[who]['password'])
    pg.click('button[type=submit]'); pg.wait_for_timeout(2500)
    return ctx, pg


def goto(path, wait=2200):
    def f(page):
        page.goto(APP + path); page.wait_for_load_state('networkidle'); page.wait_for_timeout(wait)
        page.mouse.move(W / 2 + 200, H / 2 + 120)
    return f


def slide(name):
    url = 'file:///' + os.path.join(HERE, 'slides.html').replace(os.sep, '/') + f'?s={name}'

    def f(page):
        page.goto(url); page.wait_for_load_state('load'); page.mouse.move(-50, -50)
    return f


# ─────────────────────────── 장면 ───────────────────────────

def first(page, text, exact=True):
    return page.get_by_text(text, exact=exact).first


SCENES = {}


def scene(name):
    def deco(fn): SCENES[name] = fn; return fn
    return deco


@scene('01_title')
def s_title(pg, ctx):
    record_scene(pg['slide'], '01_title', [
        ('안녕하세요. 창신대학교 캡스톤디자인 작품, 푸드가드를 소개합니다.', '창신대학교 캡스톤디자인 작품, FoodGuard 를 소개합니다', None),
        ('푸드가드는 인공지능으로 식자재 낭비를 줄이는 외식 매장 관리 서비스입니다.', 'FoodGuard 는 AI 로 식자재 낭비를 줄이는 외식 매장 관리 서비스입니다', None),
    ], setup=slide('title'))


@scene('02_problem')
def s_problem(pg, ctx):
    record_scene(pg['slide'], '02_problem', [
        ('작은 외식 매장은 대부분 점주의 경험과 감으로 식자재를 발주합니다.', '작은 외식 매장은 대부분 경험과 감으로 식자재를 발주합니다', None),
        ('많이 시키면 유통기한이 지나 버려지고, 적게 시키면 재료가 떨어져 손님을 놓칩니다.', '많이 시키면 유통기한이 지나 버려지고, 적게 시키면 품절로 손님을 놓칩니다', None),
        ('본사 역시 가맹점마다 어떤 발주가 어디까지 배송됐는지 한눈에 보기 어렵습니다.', '본사도 가맹점 발주가 어디까지 배송됐는지 한눈에 보기 어렵습니다', None),
    ], setup=slide('problem'))


@scene('03_solution')
def s_solution(pg, ctx):
    record_scene(pg['slide'], '03_solution', [
        ('푸드가드는 판매 기록과 날씨로 메뉴별 수요를 예측하고, 레시피를 따라 필요한 식자재만 발주하도록 추천합니다.',
         '판매 기록과 날씨로 수요를 예측하고, 레시피로 필요한 식자재만 추천합니다', None),
        ('입고와 유통기한, 폐기 위험과 기부까지 한 흐름으로 관리하고,', '입고·유통기한·폐기 위험·기부까지 한 흐름으로 관리하고', None),
        ('점주, 본사, 배달기사가 각자의 화면에서 같은 발주를 함께 처리합니다.', '점주·본사·배달기사가 각자의 화면에서 같은 발주를 함께 처리합니다', None),
    ], setup=slide('solution'))


@scene('04_owner_home')
def s_home(pg, ctx):
    p = pg['owner']
    def act(page):
        page.wait_for_timeout(600)
        for t in ['식자재 발주', '재고 현황', '폐기 예측 & 기부']:
            hover(page, first(page, t), steps=22); page.wait_for_timeout(450)
    record_scene(p, '04_owner_home', [
        ('지금부터 실제 화면입니다. 점주가 로그인하면 홈에서 매장 업무와 인공지능 서비스를 바로 찾을 수 있습니다.',
         '점주 홈: 매장 업무와 AI 서비스를 한곳에서', act),
    ], setup=goto('/'))


@scene('05_predict')
def s_predict(pg, ctx):
    p = pg['owner']
    def a1(page):
        page.wait_for_timeout(500)
        hover(page, page.locator('text=향후 7일 수요 예측').first, steps=20); page.wait_for_timeout(500)
        click(page, first(page, '비빔밥')); page.wait_for_timeout(1500)
        click(page, first(page, '전체'))
    def a2(page):
        page.wait_for_timeout(400); scroll(page, 620, 14); page.wait_for_timeout(600)
        hover(page, first(page, '12/06(일)', exact=False), steps=20)
    record_scene(p, '05_predict', [
        ('인공지능 수요 예측은 전체 매장과 메뉴의 판매 이력을 하나의 엑스지부스트 모델로 학습해, 앞으로 7일 동안의 메뉴별 판매량을 예측합니다.',
         '전 매장·메뉴 판매 이력을 하나의 XGBoost 모델로 학습해 7일 판매량을 예측', a1),
        ('기상청 예보와 휴무일, 점주가 남긴 단체 예약 같은 특이사항도 함께 반영합니다.',
         '기상청 예보 · 휴무일 · 점주 특이사항도 함께 반영', a2),
    ], setup=goto('/predictions', 3000))


def orders_setup(page):
    goto('/orders', 2500)(page)
    btn = page.get_by_text('알겠어요', exact=True)
    if btn.count(): btn.first.click(); page.wait_for_timeout(500)
    page.mouse.move(W / 2, H / 2 + 200)


@scene('06_orders')
def s_orders(pg, ctx):
    p = pg['owner']
    def a1(page):
        page.wait_for_timeout(500)
        hover(page, first(page, 'AI 추천 발주'), steps=24); page.wait_for_timeout(700)
        hover(page, first(page, '추천대로 발주하기'), steps=24)
    def a2(page):
        page.wait_for_timeout(300)
        hover(page, page.get_by_text('2/5', exact=True).first, steps=26); page.wait_for_timeout(1600)
        hover(page, page.get_by_text('3/5', exact=True).first, steps=20)
    record_scene(p, '06_orders', [
        ('예측 판매량에 레시피를 곱하면 식자재 사용량이 나오고, 보관기한과 입고 주기에 맞춰 필요한 만큼만 발주를 추천합니다.',
         '예측 × 레시피 = 식자재 사용량 → 보관기한·입고 주기에 맞춘 발주 추천', a1),
        ('발주는 요청, 승인, 발송, 기사 수령, 입고의 다섯 단계 고리로 지금 어디까지 왔는지 보여 줍니다.',
         '요청 · 승인 · 발송 · 기사 수령 · 입고, 5단계 고리로 배송 추적', a2),
    ], setup=orders_setup)


@scene('07_inventory')
def s_inventory(pg, ctx):
    p = pg['owner']
    def a1(page):
        page.wait_for_timeout(600)
        hover(page, first(page, '양파'), steps=26); page.wait_for_timeout(2600)
        hover(page, first(page, '돼지고기'), steps=26)
    record_scene(p, '07_inventory', [
        ('재고 현황에서는 식자재를 종류별로 보고, 마우스를 올리면 입고 묶음마다 유통기한이 얼마나 남았는지 확인할 수 있습니다.',
         '종류별 재고 · 입고 묶음별 남은 유통기한', a1),
    ], setup=goto('/inventory', 2500))


@scene('08_waste')
def s_waste(pg, ctx):
    p = pg['owner']
    def a1(page):
        page.wait_for_timeout(500)
        hover(page, first(page, '콩나물'), steps=24); page.wait_for_timeout(800)
        hover(page, first(page, '7일 안에 다 못 쓰고 버려질 식자재'), steps=24)
    def a2(page):
        page.wait_for_timeout(300)
        hover(page, first(page, '기부하기'), steps=24); page.wait_for_timeout(900)
        hover(page, first(page, '에이전트 제안'), steps=24)
    record_scene(p, '08_waste', [
        ('폐기 예측은 앞으로 7일 안에 다 쓰지 못하고 버려질 식자재를 미리 알려 줍니다.',
         '7일 안에 다 쓰지 못할 식자재를 미리 알림', a1),
        ('남을 식자재는 할인 판매로 소진하거나 기부처에 나눠 버려지는 양을 줄입니다.',
         '남을 식자재는 할인 판매 · 기부로 소진', a2),
    ], setup=goto('/waste-prediction', 2500))


@scene('09_agents')
def s_agents(pg, ctx):
    p = pg['owner']
    def a1(page):
        page.wait_for_timeout(500); scroll(page, 520, 12); page.wait_for_timeout(500)
        hover(page, first(page, '발주 참모'), steps=24)
    def a2(page):
        page.wait_for_timeout(300); hover(page, first(page, '폐기 위험'), steps=20); page.wait_for_timeout(900)
        hover(page, first(page, '사장님'), steps=20)
    record_scene(p, '09_agents', [
        ('인공지능 에이전트는 매장 기록을 살펴 발주와 폐기, 기부에 대한 제안을 먼저 올리고 근거를 설명합니다.',
         'AI 에이전트가 발주 · 폐기 · 기부 제안과 근거를 먼저 올림', a1),
        ('숫자는 코드가 계산하고 인공지능은 판단과 설명만 하며, 실제 실행은 사장님이 승인해야 이루어집니다.',
         '숫자는 코드가 계산, AI 는 설명만 · 실행은 점주 승인 후', a2),
    ], setup=goto('/agents', 2500))


@scene('10_hq_network')
def s_network(pg, ctx):
    p = pg['hq']
    def a1(page):
        page.wait_for_timeout(500)
        click(page, page.locator('button:has-text("전체 지역")').first); page.wait_for_timeout(900)
        hover(page, first(page, '서울특별시'), steps=20); page.wait_for_timeout(1100)
        hover(page, first(page, '경상남도'), steps=20); page.wait_for_timeout(1300)
        page.keyboard.press('Escape'); page.wait_for_timeout(300)
    def a2(page):
        click(page, first(page, 'FoodGuard 창원점')); page.wait_for_timeout(1800)
        scroll(page, 300, 8)
    record_scene(p, '10_hq_network', [
        ('본사 화면입니다. 지역 메뉴는 특별시와 광역시, 도를 먼저 보여 주고, 마우스를 올리면 그 안의 시군구가 펼쳐집니다.',
         '본사: 시·도 → 시·군·구 지역 메뉴', a1),
        ('발주 승인을 기다리는 가맹점만 모아 보여 주므로, 가맹점을 골라 바로 승인할 수 있습니다.',
         '승인할 발주가 있는 가맹점만 모아 바로 승인', a2),
    ], setup=goto('/admin/stores', 2500))


@scene('11_hq_delivery')
def s_delivery(pg, ctx):
    p = pg['hq']
    def a1(page):
        page.wait_for_timeout(400)
        click(page, page.locator('button:has-text("경상남도")').first); page.wait_for_timeout(1000)
        click(page, page.locator('button:has-text("FoodGuard 창원점")').first); page.wait_for_timeout(1200)
        hover(page, page.get_by_text('2/5', exact=True).first, steps=24)
    def a2(page):
        page.wait_for_timeout(300)
        click(page, page.locator('button:has-text("한꺼번에 발송")').first); page.wait_for_timeout(1300)
        click(page, page.locator('[role=dialog] button:has-text("건 발송")').first); page.wait_for_timeout(2200)
    record_scene(p, '11_hq_delivery', [
        ('배송 현황은 지역, 가맹점, 배송 단계 순서로 좁혀 보고, 점주 화면과 같은 다섯 단계 고리로 진행 상황을 확인합니다.',
         '지역 → 가맹점 → 배송 단계, 점주와 같은 5단계 고리', a1),
        ('발송을 기다리는 발주는 가맹점이나 지역 단위로 한꺼번에 발송 처리할 수 있습니다.',
         '발송 대기 발주는 가맹점·지역 단위로 일괄 발송', a2),
    ], setup=goto('/admin/orders', 2500))


@scene('12_results')
def s_results(pg, ctx):
    record_scene(pg['slide'], '12_results', [
        ('예측 성능은 과거 시점을 옮겨 가며 7일 앞을 맞히는 방식으로 검증했습니다.', '과거 시점을 옮겨 가며 7일 앞을 예측하는 방식으로 검증', None),
        ('시범 데이터 천칠백육십오 평가일에서 오차율은 9.2퍼센트로, 요일 평균, 프로펫, 엘에스티엠보다 낮았습니다.',
         '시범 데이터 1,765 평가일: 오차 9.2% — 요일 평균 · Prophet · LSTM 보다 낮음', None),
        ('또 전체 기능을 230개 항목의 자동 점검으로 확인했습니다.', '전 기능 230개 항목 자동 점검 통과', None),
    ], setup=slide('results'))


@scene('13_arch')
def s_arch(pg, ctx):
    record_scene(pg['slide'], '13_arch', [
        ('시스템은 리액트 화면, 스프링 부트 서버, 파이썬 인공지능 서비스와 TiDB 클라우드 데이터베이스로 구성했고, AWS에 도커로 배포했습니다.',
         'React · Spring Boot · FastAPI · TiDB Cloud, AWS EC2 에 Docker 로 배포', None),
    ], setup=slide('arch'))


@scene('14_ending')
def s_ending(pg, ctx):
    record_scene(pg['slide'], '14_ending', [
        ('푸드가드는 감에 의존하던 발주를 데이터로 바꿔, 매장의 비용과 버려지는 음식을 함께 줄이는 것을 목표로 합니다.',
         '감에 의존하던 발주를 데이터로 — 비용과 버려지는 음식을 함께 줄입니다', None),
        ('감사합니다.', '감사합니다', None),
    ], setup=slide('ending'))


def assemble():
    clips = [os.path.join(WORK, 'clips', f'{n}.mp4') for n in SCENES]
    missing = [c for c in clips if not os.path.exists(c)]
    if missing: raise SystemExit(f'없는 장면: {missing}')
    lst = os.path.join(WORK, 'concat.txt')
    open(lst, 'w', encoding='utf-8').write('\n'.join(f"file '{c.replace(os.sep, '/')}'" for c in clips))
    out = os.path.join(HERE, 'FoodGuard_캡스톤_전시영상.mp4')
    run([FF, '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', '-movflags', '+faststart', out])
    print('완성:', out, f'{duration(out):.1f}초')


def main():
    cred = json.load(open(sys.argv[1], encoding='utf-8'))
    only = None
    if '--only' in sys.argv: only = sys.argv[sys.argv.index('--only') + 1].split(',')
    if '--assemble' not in sys.argv or only:
        need_app = any(n[:2] in ('04', '05', '06', '07', '08', '09', '10', '11') for n in (only or SCENES))
        with sync_playwright() as p:
            b = p.chromium.launch()
            pages, ctxs = {}, []
            sctx = b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1, locale='ko-KR')
            sctx.add_init_script(OVERLAY); ctxs.append(sctx); pages['slide'] = sctx.new_page()
            if need_app:
                for who in ('owner', 'hq'):
                    c, pgx = login(b, who, cred); ctxs.append(c); pages[who] = pgx
            for name, fn in SCENES.items():
                if only and name not in only: continue
                fn(pages, None)
            b.close()
    assemble()


if __name__ == '__main__':
    main()
