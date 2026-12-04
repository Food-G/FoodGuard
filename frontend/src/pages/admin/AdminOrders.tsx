import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Typography, Button, ButtonBase, CircularProgress, Stack, Box, TextField, InputAdornment, useMediaQuery,
  Dialog, DialogTitle, DialogContent, DialogActions,
} from '@mui/material';
import { orderService } from '../../services/orderService';
import IconifyIcon from '../../components/base/IconifyIcon';
import AlertMessages from '../../components/AlertMessages';
import { RingHeader, STEPS, STEP_OF, fmt } from '../../components/OrderSteps';
import { TOSS } from '../../components/TossUI';
import { Region, regionOf, sidoLabel } from '../../utils/regions';

// 발주 관리 = 승인된 발주의 배송 절차 확인 (승인·거절은 가맹점 네트워크에서). 지역 | 가맹점 | 배송 현황 세 칸.
// 점주 식자재 발주와 같은 5단계 고리(요청·승인·발송·기사 수령·입고)로 지금 어디까지 왔는지 보여 준다
const STAGES = [
  { key: 'SEND', title: '발송 대기', hint: '승인됐어요. 발송 처리하면 배달기사 링크가 생겨요.', color: '#D97706', status: 'APPROVED' },
  { key: 'PICKUP', title: '기사 수령 대기', hint: '발송했어요. 기사가 받으면 다음 단계로 넘어가요.', color: '#7A4FD6', status: 'HQ_SENT' },
  { key: 'INSPECT', title: '점주 검수 대기', hint: '가맹점에 도착했어요. 점주가 검수하면 입고돼요.', color: TOSS.green, status: 'DRIVER_RECEIVED' },
];
const SHIPPING = new Set(STAGES.map((s) => s.status));
// 발송 대기 글자·버튼용 진한 호박색 (흰 바탕 대비 4.5:1 이상)
const SEND_INK = '#B45309';

const AdminOrders = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const filterStoreId = searchParams.get('storeId') ? Number(searchParams.get('storeId')) : null;
  const touch = useMediaQuery('(hover: none)');

  const [allRows, setAllRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [view, setView] = useState('ALL');
  const [query, setQuery] = useState('');
  const [sido, setSido] = useState('');
  const [sigun, setSigun] = useState('');
  const [storeId, setStoreId] = useState<number | null>(null);
  const [mobileDetail, setMobileDetail] = useState(false); // 좁은 화면: 가맹점을 누르면 배송 현황만
  // 발송 처리할 발주: 한 건 또는 가맹점·지역 단위 일괄
  const [sendTarget, setSendTarget] = useState<{ ids: number[]; label: string } | null>(null);
  const [sending, setSending] = useState(false);

  const loadOrders = async () => {
    try {
      const orders = await orderService.getAll();
      setAllRows((orders ?? []).map((item: any) => ({
        id: item.id,
        storeId: item.store?.id ?? null,
        storeName: item.store?.storeName ?? '-',
        region: regionOf(item.store?.region, item.store?.address),
        name: item.ingredient?.name ?? '-',
        quantity: item.orderedQty ?? item.quantity,
        unit: item.ingredient?.unit ?? '',
        status: item.status,
        // 단계마다 일어난 시각 (요청·승인·발송·기사 수령)
        times: [item.orderedAt, item.approvedAt, item.hqSentAt, item.driverReceivedAt].map((t: string | null) => (t ? new Date(t) : null)),
        deliveryToken: item.deliveryToken ?? null,
      })));
    } catch {
      setError('발주 목록을 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
    const timer = setInterval(loadOrders, 5000); // 5초마다 자동 갱신
    return () => clearInterval(timer);
  }, []);

  const handleSendConfirm = async () => {
    if (!sendTarget) return;
    setSending(true);
    let failed = 0;
    // 전용 hq-send API(유통기한·QR)도 일괄 API 도 아직 없어 상태 변경 API 를 한 건씩 부른다 (유통기한 입력은 DEV_ROADMAP D-3)
    for (const id of sendTarget.ids) {
      try { await orderService.updateStatus(id, 'HQ_SENT'); } catch { failed += 1; }
    }
    const ok = sendTarget.ids.length - failed;
    if (ok) setSuccess(`${ok}건을 발송 처리했어요. 배달기사 링크를 복사해 보내 주세요.`);
    if (failed) setError(`${failed}건은 발송 처리하지 못했어요. 다시 시도해 주세요.`);
    setSending(false);
    setSendTarget(null);
    await loadOrders();
  };


  // 배송 중 발주 (매장 하나로 들어온 주소면 그 매장만)
  const shipping = allRows.filter((r) => SHIPPING.has(r.status) && (!filterStoreId || r.storeId === filterStoreId));
  const stageOf = (key: string) => STAGES.find((s) => s.key === key);
  const inView = shipping.filter((r) => view === 'ALL' || r.status === stageOf(view)?.status);
  const waitingApproval = allRows.filter((r) => r.status === 'REQUESTED').length;

  // 왼쪽: 시·도 (발주 많은 순), 고른 시·도 아래에 시·군·구
  const tally = (rows: any[], key: (r: any) => string) => Object.entries(rows.reduce<Record<string, number>>((acc, r) => {
    const k = key(r); acc[k] = (acc[k] ?? 0) + 1; return acc;
  }, {})).sort((x, y) => y[1] - x[1]);
  const sidoList = tally(inView, (r) => r.region.sido);
  const sigunList = sido ? tally(inView.filter((r) => r.region.sido === sido), (r) => r.region.sigun || '그 밖') : [];
  const regionRows = inView.filter((r) => (!sido || r.region.sido === sido) && (!sigun || (r.region.sigun || '그 밖') === sigun));

  // 가운데: 그 지역 가맹점 (발송 대기 많은 곳 → 발주 많은 곳)
  const stores = [...regionRows.reduce((m, r) => {
    if (!m.has(r.storeId)) m.set(r.storeId, { storeId: r.storeId, storeName: r.storeName, region: r.region as Region, rows: [] as any[] });
    m.get(r.storeId)!.rows.push(r);
    return m;
  }, new Map<number, { storeId: number; storeName: string; region: Region; rows: any[] }>()).values()]
    .filter((g) => !query.trim() || g.storeName.includes(query.trim()))
    .sort((x, y) => y.rows.filter((r: any) => r.status === 'APPROVED').length - x.rows.filter((r: any) => r.status === 'APPROVED').length
      || y.rows.length - x.rows.length);

  // 오른쪽: 고른 가맹점 (없거나 목록에서 빠졌으면 맨 위 가맹점)
  const store = stores.find((g) => g.storeId === storeId) ?? stores[0] ?? null;
  const waitedSince = (r: any) => r.times[(STEP_OF[r.status] ?? 1) - 1]?.getTime() ?? 0;
  // 일괄 발송 대상 (발송 대기만): 고른 가맹점 / 고른 지역 전체 (가맹점 검색과 무관)
  const storeSend = store ? store.rows.filter((r: any) => r.status === 'APPROVED') : [];
  const regionSend = regionRows.filter((r) => r.status === 'APPROVED');
  const storeRows = store ? [...store.rows].sort((x, y) => (STEP_OF[x.status] - STEP_OF[y.status]) || (waitedSince(x) - waitedSince(y))) : [];

  // 발주 한 건 = 타일 하나 (점주 화면과 같은 고리). 여러 장이 나란히 놓이므로 바탕은 모두 흰색으로 같게 두고,
  // 단계 색은 고리·윗선·버튼에만 쓴다. 본사가 할 일(발송 처리)이 있는 타일만 윗선을 굵게
  const tile = (r: any) => {
    const stage = STAGES.find((s) => s.status === r.status)!;
    const done = STEP_OF[r.status] ?? 1;
    const todo = r.status === 'APPROVED';
    const ink = TOSS.text;
    const sub = TOSS.sub;
    return (
      <Box key={r.id} sx={{
        display: 'flex', flexDirection: 'column', borderRadius: '16px', p: 1.75, minHeight: 196, bgcolor: '#FFFFFF',
        '&:hover .ring-wrap': { transform: 'scale(1.08)' }, '&:hover .ring-hint': { opacity: 1, height: 'auto' },
        border: `1px solid ${TOSS.line}`, boxShadow: `inset 0 ${todo ? 4 : 2}px 0 ${todo ? stage.color : `${stage.color}66`}`,
      }}>
        <RingHeader done={done} times={r.times} status={r.status} color={stage.color} solid={false} touch={touch} />
        <Typography noWrap sx={{ fontSize: 15, fontWeight: 700, color: ink, mt: 1.5 }}>{r.name}</Typography>
        <Typography sx={{ fontSize: 22, fontWeight: 800, color: ink, letterSpacing: '-0.02em', lineHeight: 1.2 }}>
          {r.quantity}<Box component="span" sx={{ fontSize: 14, fontWeight: 700, color: sub, ml: 0.25 }}>{r.unit}</Box>
        </Typography>
        <Typography sx={{ fontSize: 12, color: sub, mt: 0.5 }}>요청 {fmt(r.times[0])}</Typography>
        {done > 1 && r.times[done - 1] && <Typography sx={{ fontSize: 12, color: sub }}>{STEPS[done - 1]} {fmt(r.times[done - 1])}</Typography>}
        <Box sx={{ mt: 'auto', pt: 1.25 }}>
          {r.status === 'APPROVED' ? (
            <Button fullWidth onClick={() => setSendTarget({ ids: [r.id], label: `${r.storeName} ${r.name}` })} startIcon={<IconifyIcon icon="mingcute:send-plane-line" width={16} />}
              sx={{ borderRadius: '12px', py: 0.75, fontSize: 14, fontWeight: 800, bgcolor: `${stage.color}17`, color: SEND_INK, '&:hover': { bgcolor: `${stage.color}29` } }}>
              발송 처리
            </Button>
          ) : r.status === 'HQ_SENT' && r.deliveryToken ? (
            <Button fullWidth startIcon={<IconifyIcon icon="mingcute:link-line" width={16} />}
              onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/driver/${r.deliveryToken}`); setSuccess('배달기사 링크를 복사했어요.'); }}
              sx={{ borderRadius: '12px', py: 0.75, fontSize: 14, fontWeight: 700, bgcolor: `${stage.color}12`, color: stage.color, '&:hover': { bgcolor: `${stage.color}22` } }}>
              기사 링크 복사
            </Button>
          ) : (
            <Typography sx={{ fontSize: 12.5, color: TOSS.sub, textAlign: 'center', py: 0.8 }}>점주 검수를 기다려요</Typography>
          )}
        </Box>
      </Box>
    );
  };

  const views = [{ key: 'ALL', title: '배송 중 전체', color: TOSS.text, hint: '' }, ...STAGES];
  const curTitle = views.find((v) => v.key === view)!.title;
  const pickSido = (k: string) => { setSido(k); setSigun(''); setStoreId(null); setMobileDetail(false); };

  // 세 칸의 공통 틀
  const pane = { bgcolor: '#FFFFFF', borderRadius: '18px', boxShadow: '0 1px 2px rgba(15,30,50,0.05), 0 6px 18px rgba(15,30,50,0.05)', overflow: 'hidden' };
  const paneHead = (title: string, sub?: string) => (
    <Box sx={{ px: 2, pt: 1.75, pb: 1.25 }}>
      <Typography sx={{ fontSize: 14, fontWeight: 800, color: TOSS.text }}>{title}</Typography>
      {sub && <Typography sx={{ fontSize: 12, color: TOSS.sub }}>{sub}</Typography>}
    </Box>
  );
  const navItem = (key: string, label: string, n: number, on: boolean, onClick: () => void, indent = false) => (
    <ButtonBase key={key} onClick={onClick} sx={{ width: 1, justifyContent: 'space-between', px: indent ? 3 : 2, py: indent ? 0.75 : 1,
      fontSize: indent ? 13 : 14, fontWeight: on ? 800 : 600, color: on ? TOSS.green : TOSS.text, textAlign: 'left',
      bgcolor: on ? '#E7F6F0' : 'transparent', borderLeft: `3px solid ${on ? TOSS.green : 'transparent'}`, '&:hover': { bgcolor: on ? '#E7F6F0' : '#F6F8F9' } }}>
      <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</Box>
      <Box component="span" sx={{ fontSize: 12.5, fontWeight: 800, color: on ? TOSS.green : TOSS.sub, ml: 1 }}>{n}</Box>
    </ButtonBase>
  );
  const stageBadges = (rows: any[]) => (
    <Stack direction="row" gap={0.5} flexWrap="wrap">
      {STAGES.map((s) => {
        const n = rows.filter((r) => r.status === s.status).length;
        return n ? (
          <Box key={s.key} sx={{ px: 0.9, py: 0.2, borderRadius: '999px', fontSize: 11.5, fontWeight: 800, color: s.color, bgcolor: `${s.color}14` }}>
            {s.title} {n}
          </Box>
        ) : null;
      })}
    </Stack>
  );

  return (
    <Stack gap={2}>
      <AlertMessages error={error} success={success}
        onClearError={() => setError('')} onClearSuccess={() => setSuccess('')} />

      {/* 제목 */}
      <Box>
        {filterStoreId && (
          <ButtonBase onClick={() => navigate('/admin/orders')} sx={{ gap: 0.5, mb: 0.5, fontSize: 13, fontWeight: 700, color: TOSS.sub, borderRadius: '6px' }}>
            <IconifyIcon icon="mingcute:left-line" width={14} />전체 배송 보기
          </ButtonBase>
        )}
        <Typography sx={{ fontSize: 22, fontWeight: 800, color: TOSS.text, letterSpacing: '-0.02em' }}>배송 현황</Typography>
        <Typography sx={{ fontSize: 13, color: TOSS.sub }}>지역 → 가맹점을 고르면 그 가맹점의 배송 단계가 보여요. 고리의 칸을 가리키면 단계별 시각이 나와요.</Typography>
      </Box>

      {/* 단계 요약: 누르면 세 칸 모두 그 단계만 */}
      <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(4, 1fr)' } }}>
        {views.map((v) => {
          const on = view === v.key;
          const c = shipping.filter((r) => v.key === 'ALL' || r.status === stageOf(v.key)?.status).length;
          return (
            <ButtonBase key={v.key} onClick={() => setView(v.key)} aria-pressed={on}
              sx={{ display: 'block', textAlign: 'left', px: 1.75, py: 1.25, borderRadius: '14px', transition: 'all .15s',
                bgcolor: on ? '#FFFFFF' : TOSS.bg, boxShadow: on ? `inset 0 0 0 2px ${v.color}, 0 6px 18px rgba(15,30,50,0.06)` : 'none' }}>
              <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: TOSS.sub }}>{v.title}</Typography>
              <Typography sx={{ fontSize: 22, fontWeight: 900, lineHeight: 1.2, color: c ? v.color : TOSS.text }}>
                {loading ? '…' : c}<Box component="span" sx={{ fontSize: 13, fontWeight: 700, color: TOSS.sub, ml: 0.25 }}>건</Box>
              </Typography>
            </ButtonBase>
          );
        })}
      </Box>

      {/* 승인은 가맹점 네트워크에서 */}
      {!filterStoreId && waitingApproval > 0 && (
        <ButtonBase onClick={() => navigate('/admin/stores')}
          sx={{ justifyContent: 'space-between', px: 2, py: 1.1, borderRadius: '12px', bgcolor: TOSS.bg, color: TOSS.text, fontSize: 13.5, fontWeight: 700 }}>
          <Stack direction="row" alignItems="center" gap={1}>
            <IconifyIcon icon="mingcute:time-line" width={17} />
            승인을 기다리는 발주 {waitingApproval}건은 가맹점 네트워크에서 승인해요
          </Stack>
          <IconifyIcon icon="mingcute:right-line" width={16} />
        </ButtonBase>
      )}

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box>
      ) : inView.length === 0 ? (
        <Stack alignItems="center" gap={1} sx={{ py: 8 }}>
          <IconifyIcon icon="mingcute:truck-line" width={44} color={TOSS.sub} />
          <Typography sx={{ fontWeight: 700, color: TOSS.sub }}>{curTitle} 발주가 없어요.</Typography>
        </Stack>
      ) : (
        /* 지역 | 가맹점 | 배송 현황 (좁은 화면은 위아래, 가맹점을 누르면 배송 현황만) */
        <Box sx={{ display: 'grid', gap: 1.5, alignItems: 'start',
          gridTemplateColumns: { xs: '1fr', md: '200px 280px minmax(0, 1fr)' } }}>
          {/* 지역 */}
          <Box sx={{ ...pane, display: { xs: mobileDetail ? 'none' : 'block', md: 'block' }, pb: 1 }}>
            {paneHead('지역', `${sidoList.length}곳에서 배송 중`)}
            {navItem('all', '전체 지역', inView.length, !sido, () => pickSido(''))}
            {sidoList.map(([k, n]) => (
              <Box key={k}>
                {navItem(k, sidoLabel(k), n, sido === k && !sigun, () => pickSido(k))}
                {sido === k && sigunList.length > 1 && sigunList.map(([g, m]) =>
                  navItem(`${k}-${g}`, g, m, sigun === g, () => { setSigun(g); setStoreId(null); }, true))}
              </Box>
            ))}
          </Box>

          {/* 가맹점 */}
          <Box sx={{ ...pane, display: { xs: mobileDetail ? 'none' : 'block', md: 'block' } }}>
            {paneHead(sido ? `${sidoLabel(sido)}${sigun ? ` ${sigun}` : ''} 가맹점` : '전체 가맹점', `${stores.length}곳`)}
            <Box sx={{ px: 1.5, pb: 1 }}>
              <TextField size="small" fullWidth placeholder="가맹점 찾기" value={query} onChange={(e) => setQuery(e.target.value)}
                inputProps={{ 'aria-label': '가맹점 검색' }}
                sx={{ '& .MuiInputBase-root': { height: 36, borderRadius: '10px', bgcolor: TOSS.bg }, '& fieldset': { border: 'none' } }}
                InputProps={{ startAdornment: <InputAdornment position="start"><IconifyIcon icon="mingcute:search-line" width={16} color={TOSS.sub} /></InputAdornment> }} />
            </Box>
            {regionSend.length > 1 && (
              <Box sx={{ px: 1.5, pb: 1 }}>
                <Button fullWidth size="small" disabled={sending} startIcon={<IconifyIcon icon="mingcute:send-plane-line" width={15} />}
                  onClick={() => setSendTarget({ ids: regionSend.map((r) => r.id), label: `${sido ? `${sidoLabel(sido)}${sigun ? ` ${sigun}` : ''}` : '전체 지역'} 발송 대기` })}
                  sx={{ borderRadius: '10px', fontWeight: 800, color: SEND_INK, bgcolor: '#FEF3E2', '&:hover': { bgcolor: '#FCE7C8' } }}>
                  이 지역 발송 대기 {regionSend.length}건 모두 발송
                </Button>
              </Box>
            )}
            <Box sx={{ maxHeight: { md: 560 }, overflowY: 'auto' }}>
              {stores.length === 0 ? (
                <Typography sx={{ px: 2, py: 3, fontSize: 13, color: TOSS.sub }}>찾는 가맹점이 없어요.</Typography>
              ) : stores.map((g) => {
                const on = store?.storeId === g.storeId;
                return (
                  <ButtonBase key={g.storeId} onClick={() => { setStoreId(g.storeId); setMobileDetail(true); }}
                    sx={{ width: 1, display: 'block', textAlign: 'left', px: 2, py: 1.25, borderTop: `1px solid ${TOSS.line}`,
                      bgcolor: on ? '#F1FAF6' : 'transparent', boxShadow: on ? `inset 3px 0 0 ${TOSS.green}` : 'none', '&:hover': { bgcolor: on ? '#F1FAF6' : '#F8F9FA' } }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="baseline" gap={1}>
                      <Typography noWrap sx={{ fontSize: 14.5, fontWeight: 800, color: on ? TOSS.green : TOSS.text }}>{g.storeName}</Typography>
                      <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: TOSS.sub, flexShrink: 0 }}>{g.rows.length}건</Typography>
                    </Stack>
                    <Typography noWrap sx={{ fontSize: 12, color: TOSS.sub, mb: 0.6 }}>
                      {[sidoLabel(g.region.sido), g.region.sigun].filter(Boolean).join(' ')}
                    </Typography>
                    {stageBadges(g.rows)}
                  </ButtonBase>
                );
              })}
            </Box>
          </Box>

          {/* 배송 현황 */}
          <Box sx={{ ...pane, p: 2, display: { xs: mobileDetail ? 'block' : 'none', md: 'block' }, minHeight: { md: 420 } }}>
            {!store ? (
              <Typography sx={{ py: 6, textAlign: 'center', color: TOSS.sub }}>가맹점을 골라 주세요.</Typography>
            ) : (
              <>
                <ButtonBase onClick={() => setMobileDetail(false)}
                  sx={{ display: { xs: 'inline-flex', md: 'none' }, gap: 0.5, mb: 1, fontSize: 13, fontWeight: 700, color: TOSS.sub, borderRadius: '6px' }}>
                  <IconifyIcon icon="mingcute:left-line" width={14} />가맹점 목록
                </ButtonBase>
                <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} gap={1} mb={1.75}>
                  <Stack direction="row" alignItems="center" gap={1.25} sx={{ minWidth: 0 }}>
                    <Box sx={{ width: 40, height: 40, borderRadius: '12px', bgcolor: '#E7F6F0', color: TOSS.green, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <IconifyIcon icon="mingcute:store-2-line" width={21} />
                    </Box>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography noWrap sx={{ fontSize: 18, fontWeight: 800, color: TOSS.text }}>{store.storeName}</Typography>
                      <Typography noWrap sx={{ fontSize: 12.5, color: TOSS.sub }}>
                        {[sidoLabel(store.region.sido), store.region.sigun, store.region.sgg].filter(Boolean).join(' ')} · 배송 중 {store.rows.length}건
                      </Typography>
                    </Box>
                  </Stack>
                  <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
                    {stageBadges(store.rows)}
                    {storeSend.length > 1 && (
                      <Button size="small" variant="contained" disableElevation disabled={sending}
                        startIcon={<IconifyIcon icon="mingcute:send-plane-line" width={15} />}
                        onClick={() => setSendTarget({ ids: storeSend.map((r: any) => r.id), label: `${store.storeName} 발송 대기` })}
                        sx={{ borderRadius: '10px', fontWeight: 800, bgcolor: SEND_INK, '&:hover': { bgcolor: '#92400E' } }}>
                        {storeSend.length}건 한꺼번에 발송
                      </Button>
                    )}
                  </Stack>
                </Stack>
                {view !== 'ALL' && <Typography sx={{ fontSize: 13, color: TOSS.sub, mb: 1.25 }}>{stageOf(view)?.hint}</Typography>}
                <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: 'repeat(auto-fill, minmax(176px, 1fr))' }}>
                  {storeRows.map(tile)}
                </Box>
              </>
            )}
          </Box>
        </Box>
      )}

      <Dialog open={sendTarget !== null} onClose={() => !sending && setSendTarget(null)} maxWidth="xs" fullWidth
        PaperProps={{ sx: { borderRadius: '20px' } }}>
        <DialogTitle sx={{ fontWeight: 800 }}>
          {sendTarget && sendTarget.ids.length > 1 ? `${sendTarget.ids.length}건을 한꺼번에 발송할까요?` : '발송 처리할까요?'}
        </DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: 14, fontWeight: 700, color: TOSS.text }}>{sendTarget?.label}</Typography>
          <Typography variant="body2" color="text.secondary" mt={0.5}>발송 처리하면 발주마다 배달기사 링크를 복사할 수 있어요.</Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setSendTarget(null)} disabled={sending} sx={{ borderRadius: '10px', color: TOSS.sub }}>취소</Button>
          <Button variant="contained" disableElevation onClick={handleSendConfirm} disabled={sending}
            startIcon={sending ? <CircularProgress size={15} color="inherit" /> : null}
            sx={{ borderRadius: '10px', fontWeight: 800 }}>
            {sending ? '발송 처리 중…' : sendTarget && sendTarget.ids.length > 1 ? `${sendTarget.ids.length}건 발송` : '발송 처리'}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
};

export default AdminOrders;
