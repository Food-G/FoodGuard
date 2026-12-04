import { useEffect, useRef, useState } from 'react';
import {
  Typography, Box, Paper, Grid, Stack, useTheme,
  TextField, InputAdornment,
  CircularProgress, Alert, Chip, Button, Tab, Tabs, Tooltip,
} from '@mui/material';
import { storeService } from '../../services/storeService';
import { orderService } from '../../services/orderService';
import { agentService } from '../../services/agentService';
import IconifyIcon from '../../components/base/IconifyIcon';
import RegionPicker from '../../components/RegionPicker';
import RegionCards from '../../components/RegionCards';
import { EMPTY_REGION, Region, inRegion, regionOf } from '../../utils/regions';

declare global {
  interface Window {
    daum: {
      Postcode: new (config: { oncomplete: (data: any) => void }) => { open: () => void };
    };
  }
}

const SIDO_MAP: Record<string, string> = {
  '서울특별시': '서울', '부산광역시': '부산', '대구광역시': '대구',
  '인천광역시': '인천', '광주광역시': '광주', '대전광역시': '대전',
  '울산광역시': '울산', '세종특별자치시': '세종', '경기도': '경기',
  '강원도': '강원', '강원특별자치도': '강원', '충청북도': '충북',
  '충청남도': '충남', '전라북도': '전북', '전북특별자치도': '전북',
  '전라남도': '전남', '경상북도': '경북', '경상남도': '경남',
  '제주특별자치도': '제주',
};

const normalizeRegion = (sido: string) => SIDO_MAP[sido] ?? sido;

const POSTCODE_SCRIPT_URL = 'https://t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';

// AI 발주 심사 결과 표시 (위험 점수 + 권고)
const REVIEW: Record<string, { label: string; color: string; bg: string }> = {
  reject: { label: '거절 검토', color: '#E5484D', bg: '#FDECEC' },
  review: { label: '확인 필요', color: '#D97706', bg: '#FFF4E5' },
  approve: { label: '이상 없음', color: '#1D9E75', bg: '#E7F6F0' },
};

const StoreManagement = () => {
  const theme = useTheme();
  const [stores, setStores] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState<Region>(EMPTY_REGION);
  const [selectedStore, setSelectedStore] = useState<any>(null);
  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState({
    storeName: '', address: '', detailAddress: '', phone: '', region: '',
  });
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [success, setSuccess] = useState('');
  const [detailTab, setDetailTab] = useState(0);
  const [pendingOrders, setPendingOrders] = useState<any[]>([]);
  const [flags, setFlags] = useState<Record<number, any>>({});
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [pendingStoreIds, setPendingStoreIds] = useState<Set<number>>(new Set());
  const scriptLoaded = useRef(false);

  const loadPostcodeScript = () => {
    if (scriptLoaded.current || document.getElementById('daum-postcode-script')) {
      scriptLoaded.current = true;
      return;
    }
    const script = document.createElement('script');
    script.id = 'daum-postcode-script';
    script.src = POSTCODE_SCRIPT_URL;
    script.onload = () => { scriptLoaded.current = true; };
    document.head.appendChild(script);
  };

  useEffect(() => {
    storeService.getAll()
      .then((list: any[]) => setStores(list ?? []))
      .catch(() => setError('가맹점 목록을 불러오지 못했습니다.'))
      .finally(() => setLoading(false));
    loadPostcodeScript();

    const loadPendingStores = () =>
      orderService.getAll().then((orders: any[]) => {
        const ids = new Set<number>(
          (orders ?? []).filter((o: any) => o.status === 'REQUESTED').map((o: any) => o.store?.id).filter(Boolean)
        );
        setPendingStoreIds(ids);
      }).catch(() => {});
    loadPendingStores();
    const timer = setInterval(loadPendingStores, 5000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setEditMode(false);
    setDetailTab(0);
    if (!selectedStore?.id) return;
    setOrdersLoading(true);
    // AI 발주 심사 점수 (못 불러와도 승인은 그대로 할 수 있다). 최신순이라 같은 발주는 가장 최근 심사를 쓴다
    agentService.getOrderFlags().then((rows) => {
      const next: Record<number, any> = {};
      rows.forEach((p) => { if (next[p.payload.orderId] === undefined) next[p.payload.orderId] = { ...p.payload, rationale: p.rationale }; });
      setFlags(next);
    }).catch(() => {});
    orderService.getByStore(selectedStore.id)
      .then((orders: any[]) =>
        setPendingOrders((orders ?? []).filter((o: any) => o.status === 'REQUESTED'))
      )
      .catch(() => {})
      .finally(() => setOrdersLoading(false));
  }, [selectedStore?.id]);

  // 매장마다 시·도·시군구를 한 번 정해 둔다 (지역 표기가 제각각이라)
  const located = stores.map((s: any) => ({ store: s, region: regionOf(s.region, s.address) }));
  // 목록에는 발주 승인을 기다리는 가맹점만 보인다
  const pendingLocated = located.filter((x) => pendingStoreIds.has(x.store.id));
  const countIn = (r: Region) => pendingLocated.filter((x) => inRegion(x.region, r)).length;
  const filtered = pendingLocated.filter(({ store: s, region }) =>
    s.storeName?.toLowerCase().includes(search.toLowerCase()) && inRegion(region, regionFilter)).map((x) => x.store);
  // 시·도별 요약 카드 (가맹점이 있는 곳만, 많은 순)
  // 시·도별 요약 카드: 발주 대기 가맹점 수 (전체 가맹점 수는 아래 줄에)
  const regionCards = Object.values(located.reduce<Record<string, { sido: string; total: number; pending: number }>>((acc, x) => {
    const k = x.region.sido;
    acc[k] ??= { sido: k, total: 0, pending: 0 };
    acc[k].total += 1;
    if (pendingStoreIds.has(x.store.id)) acc[k].pending += 1;
    return acc;
  }, {})).filter((c) => c.pending > 0).sort((a, b) => b.pending - a.pending)
    .map((c) => ({ sido: c.sido, value: c.pending, sub: `전체 ${c.total}곳 중`, alert: true }));

  const openPostcode = () => {
    if (!window.daum?.Postcode) {
      setError('주소 검색 서비스를 불러오는 중입니다. 잠시 후 다시 시도해주세요.');
      return;
    }
    new window.daum.Postcode({
      oncomplete: (data: any) => {
        const fullAddress = data.roadAddress || data.jibunAddress;
        const region = normalizeRegion(data.sido);
        setEditForm((prev) => ({ ...prev, address: fullAddress, region, detailAddress: '' }));
      },
    }).open();
  };

  const handleEditChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEditForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const startEdit = () => {
    setEditForm({
      storeName: selectedStore.storeName,
      address: selectedStore.address ?? '',
      detailAddress: '',
      phone: selectedStore.phone ?? '',
      region: selectedStore.region ?? '',
    });
    setEditMode(true);
  };

  const handleEditSubmit = async () => {
    if (!editForm.storeName || !editForm.address || !editForm.phone) {
      setError('가게 이름, 주소, 전화번호를 모두 입력해주세요.');
      return;
    }
    setEditSubmitting(true);
    setError('');
    const fullAddress = editForm.detailAddress
      ? `${editForm.address} ${editForm.detailAddress}`
      : editForm.address;
    try {
      await storeService.update(selectedStore.id, {
        storeName: editForm.storeName,
        address: fullAddress,
        phone: editForm.phone,
        region: editForm.region,
      });
      setSuccess('가맹점 정보가 수정되었습니다!');
      setEditMode(false);
      const updated = await storeService.getAll();
      setStores(updated ?? []);
      setSelectedStore((updated ?? []).find((s: any) => s.id === selectedStore.id) ?? null);
    } catch {
      setError('가맹점 수정에 실패했습니다.');
    } finally {
      setEditSubmitting(false);
    }
  };

  const infoItems = selectedStore
    ? [
        { label: '지역', value: selectedStore.region ?? '-', icon: 'mingcute:location-line' },
        { label: '전화번호', value: selectedStore.phone ?? '-', icon: 'mingcute:phone-line' },
        { label: '점주 이메일', value: selectedStore.user?.email ?? '-', icon: 'mingcute:mail-line' },
        { label: '개점일', value: selectedStore.openedAt ?? '-', icon: 'mingcute:calendar-line' },
        { label: '등록일', value: selectedStore.createdAt ? new Date(selectedStore.createdAt).toLocaleDateString() : '-', icon: 'mingcute:time-line' },
        { label: '주소', value: selectedStore.address ?? '미등록', icon: 'mingcute:map-pin-line' },
      ]
    : [];

  return (
    <Stack gap={3.5} sx={{ bgcolor: 'background.default' }}>
      {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
      {success && <Alert severity="success" onClose={() => setSuccess('')}>{success}</Alert>}

      {/* 지역별 요약: 누르면 그 시·도만 */}
      {!loading && (
        <RegionCards items={regionCards} unit="곳" selected={regionFilter.sigun ? '' : regionFilter.sido}
          onSelect={(sido) => setRegionFilter({ sido, sigun: '', sgg: '' })}
          total={{ value: pendingLocated.length, sub: `전체 ${stores.length}곳 중 발주 대기` }} />
      )}

      {/* 검색 + 필터 바 */}
      <Stack direction="row" gap={2} alignItems="center" flexWrap="wrap">
        <TextField
          size="small"
          placeholder="가맹점명 검색..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ width: 280 }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <IconifyIcon icon="mingcute:search-2-line" width={18} color={theme.palette.text.secondary} />
              </InputAdornment>
            ),
          }}
        />
        <RegionPicker value={regionFilter} onChange={setRegionFilter} count={countIn} />
        <Chip
          label={loading ? '로딩 중...' : `발주 대기 ${filtered.length}곳`}
          color="primary" variant="outlined" size="small"
        />
      </Stack>

      <Grid container spacing={2.5}>
        {/* 왼쪽: 가맹점 목록 */}
        <Grid item xs={12} md={4}>
          <Paper sx={{
            border: `1px solid ${theme.palette.divider}`, borderRadius: '10px',
            height: 600, overflow: 'hidden', display: 'flex', flexDirection: 'column',
          }}>
            <Box sx={{ px: 2.5, py: 2, borderBottom: `1px solid ${theme.palette.divider}` }}>
              <Typography variant="subtitle1" fontWeight={700} color="text.primary">발주 대기 가맹점</Typography>
              <Typography variant="caption" color="text.secondary">승인할 발주가 있는 가맹점만 보여요</Typography>
            </Box>

            {loading ? (
              <Box sx={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                <CircularProgress />
              </Box>
            ) : filtered.length === 0 ? (
              <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 1 }}>
                <IconifyIcon icon="mingcute:search-2-line" width={32} color={theme.palette.text.disabled} />
                <Typography color="text.secondary" fontSize={14}>{pendingStoreIds.size === 0 ? '발주 승인을 기다리는 가맹점이 없어요.' : '조건에 맞는 가맹점이 없어요.'}</Typography>
              </Box>
            ) : (
              <Box sx={{ flex: 1, overflowY: 'auto' }}>
                {filtered.map((store: any, idx: number) => {
                  const isSelected = selectedStore?.id === store.id;
                  return (
                    <Box
                      key={store.id}
                      onClick={() => setSelectedStore(store)}
                      sx={{
                        px: 2.5, py: 1.75,
                        cursor: 'pointer',
                        borderLeft: `3px solid ${isSelected ? theme.palette.primary.main : 'transparent'}`,
                        bgcolor: isSelected ? `${theme.palette.primary.main}0A` : 'transparent',
                        transition: 'background 0.12s',
                        borderTop: idx > 0 ? `1px solid ${theme.palette.divider}` : 'none',
                        '&:hover': { bgcolor: isSelected ? `${theme.palette.primary.main}12` : 'action.hover' },
                      }}
                    >
                      <Stack direction="row" gap={1.5} alignItems="center">
                        <Box sx={{
                          width: 36, height: 36, flexShrink: 0, borderRadius: 2,
                          bgcolor: isSelected ? 'primary.main' : 'primary.light', color: isSelected ? 'common.white' : 'primary.main',
                          display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all .15s',
                        }}>
                          <IconifyIcon icon="mingcute:store-2-line" width={19} />
                        </Box>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Stack direction="row" justifyContent="space-between" alignItems="center">
                            <Typography
                              fontWeight={700} fontSize={14}
                              color={isSelected ? 'primary.main' : 'text.primary'}
                              noWrap sx={{ maxWidth: 140 }}
                            >
                              {store.storeName}
                            </Typography>
                            <Stack direction="row" gap={0.5} alignItems="center">
                              {pendingStoreIds.has(store.id) && (
                                <Chip
                                  label="대기"
                                  size="small"
                                  color="warning"
                                  sx={{ height: 18, fontSize: 10, fontWeight: 700, '& .MuiChip-label': { px: 0.6 } }}
                                />
                              )}
                              <Chip
                                label={store.isActive ? '운영중' : '비활성'}
                                size="small"
                                color={store.isActive ? 'success' : 'default'}
                                sx={{ height: 18, fontSize: 10, fontWeight: 700, '& .MuiChip-label': { px: 0.75 } }}
                              />
                            </Stack>
                          </Stack>
                          <Stack direction="row" gap={0.5} mt={0.5} alignItems="center">
                            <IconifyIcon icon="mingcute:location-line" width={12} color={theme.palette.text.disabled} />
                            <Typography variant="caption" color="text.secondary">{(() => { const r = regionOf(store.region, store.address); return [r.sido, r.sigun].filter(Boolean).join(' ') || store.region || '-'; })()}</Typography>
                            <Typography variant="caption" color="text.disabled" mx={0.25}>·</Typography>
                            <Typography variant="caption" color="text.secondary" noWrap sx={{ maxWidth: 140 }}>
                              {store.user?.email ?? '-'}
                            </Typography>
                          </Stack>
                        </Box>
                      </Stack>
                    </Box>
                  );
                })}
              </Box>
            )}
          </Paper>
        </Grid>

        {/* 오른쪽: 가맹점 상세 */}
        <Grid item xs={12} md={8}>
          {!selectedStore ? (
            <Paper sx={{
              border: `1px solid ${theme.palette.divider}`, borderRadius: '10px', height: 600,
              display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 2,
            }}>
              <Box sx={{ p: 3, borderRadius: '50%', bgcolor: 'action.hover', display: 'flex' }}>
                <IconifyIcon icon="mingcute:store-2-line" width={44} color={theme.palette.text.disabled} />
              </Box>
              <Typography color="text.secondary" fontWeight={600}>가맹점을 선택하면 상세 정보가 표시됩니다.</Typography>
              <Typography variant="caption" color="text.disabled">왼쪽 목록에서 가맹점을 클릭하세요</Typography>
            </Paper>
          ) : (
            <Paper sx={{ border: `1px solid ${theme.palette.divider}`, borderRadius: '10px', height: 600, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              {/* 헤더 */}
              <Box sx={{ px: 3, pt: 2.5 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                  <Box>
                    <Typography variant="h5" fontWeight={800} color="text.primary">{selectedStore.storeName}</Typography>
                    <Typography variant="body2" color="text.secondary" mt={0.5}>
                      {selectedStore.address ?? '주소 미등록'}
                    </Typography>
                  </Box>
                  <Stack direction="row" gap={1} alignItems="center">
                    <Chip label={selectedStore.isActive ? '운영중' : '비활성'}
                      color={selectedStore.isActive ? 'success' : 'default'} sx={{ fontWeight: 700 }} />
                    {!editMode && detailTab === 0 && (
                      <Button size="small" variant="outlined" onClick={startEdit}
                        startIcon={<IconifyIcon icon="mingcute:edit-2-line" width={14} />}>
                        수정
                      </Button>
                    )}
                  </Stack>
                </Stack>

                <Tabs value={detailTab} onChange={(_, v) => { setDetailTab(v); setEditMode(false); }}
                  sx={{ mt: 1.5, borderBottom: `1px solid ${theme.palette.divider}` }}>
                  <Tab label="가맹점 정보" />
                  <Tab label={
                    <Stack direction="row" gap={0.75} alignItems="center">
                      발주 대기
                      {pendingOrders.length > 0 && (
                        <Chip label={pendingOrders.length} color="warning" size="small"
                          sx={{ height: 18, fontSize: 10, fontWeight: 700 }} />
                      )}
                    </Stack>
                  } />
                </Tabs>
              </Box>

              {/* 탭 내용 */}
              <Box sx={{ flex: 1, overflowY: 'auto', p: 3 }}>
                {detailTab === 0 && (
                  <>
                    {editMode ? (
                      <Stack gap={2}>
                        <TextField label="가게 이름" name="storeName" value={editForm.storeName} onChange={handleEditChange} size="small" fullWidth required />
                        <Stack gap={1}>
                          <TextField
                            label="기본 주소" value={editForm.address} size="small" fullWidth required
                            InputProps={{
                              readOnly: true,
                              endAdornment: (
                                <InputAdornment position="end">
                                  <Button variant="contained" size="small" onClick={openPostcode}
                                    sx={{ borderRadius: 1.5, px: 1.5, whiteSpace: 'nowrap' }}
                                    startIcon={<IconifyIcon icon="mingcute:search-2-line" width={15} />}>
                                    주소 검색
                                  </Button>
                                </InputAdornment>
                              ),
                            }}
                          />
                          {editForm.address && (
                            <TextField label="상세 주소" name="detailAddress" value={editForm.detailAddress} onChange={handleEditChange} size="small" placeholder="동/호수, 건물명 등 (선택)" fullWidth />
                          )}
                          {editForm.region && (
                            <Stack direction="row" gap={1} alignItems="center">
                              <IconifyIcon icon="mingcute:location-fill" width={15} color="primary.main" />
                              <Typography variant="caption" color="primary.main" fontWeight={700}>지역: {editForm.region}</Typography>
                            </Stack>
                          )}
                        </Stack>
                        <TextField label="전화번호" name="phone" value={editForm.phone} onChange={handleEditChange} size="small" placeholder="010-0000-0000" fullWidth required />
                        <Stack direction="row" gap={1.5} mt={1}>
                          <Button variant="contained" fullWidth size="large" onClick={handleEditSubmit}
                            disabled={editSubmitting}
                            startIcon={editSubmitting ? <CircularProgress size={18} color="inherit" /> : null}
                            sx={{ borderRadius: '10px', py: 1.5 }}>
                            {editSubmitting ? '저장 중...' : '저장'}
                          </Button>
                          <Button variant="outlined" size="large" onClick={() => setEditMode(false)}
                            sx={{ borderRadius: '10px', py: 1.5, minWidth: 80 }}>
                            취소
                          </Button>
                        </Stack>
                      </Stack>
                    ) : (
                      <>
                        <Grid container spacing={2}>
                          {infoItems.map((item) => (
                            <Grid item xs={12} sm={6} key={item.label}>
                              <Stack direction="row" gap={1} alignItems="center">
                                <IconifyIcon icon={item.icon} width={15} color={theme.palette.text.secondary} />
                                <Typography variant="body2" color="text.secondary" sx={{ minWidth: 72 }}>{item.label}</Typography>
                                <Typography variant="body2" fontWeight={600} color="text.primary" noWrap>{item.value}</Typography>
                              </Stack>
                            </Grid>
                          ))}
                        </Grid>
                      </>
                    )}
                  </>
                )}

                {detailTab === 1 && (
                  <>
                    {ordersLoading ? (
                      <Box sx={{ display: 'flex', justifyContent: 'center', pt: 4 }}>
                        <CircularProgress />
                      </Box>
                    ) : pendingOrders.length === 0 ? (
                      <Stack alignItems="center" justifyContent="center" gap={1.5} sx={{ pt: 6 }}>
                        <IconifyIcon icon="mingcute:check-circle-fill" color={theme.palette.success.main} width={44} />
                        <Typography color="text.secondary" fontWeight={600}>대기 중인 발주가 없습니다.</Typography>
                      </Stack>
                    ) : (
                      <Stack gap={1.5}>
                        {/* 위험 점수 높은 발주부터 */}
                        {[...pendingOrders].sort((a, b) => (flags[b.id]?.score ?? -1) - (flags[a.id]?.score ?? -1)).map((order: any) => (
                          <Paper key={order.id} variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
                            <Stack direction="row" justifyContent="space-between" alignItems="center">
                              <Box>
                                <Typography fontWeight={700} fontSize={14}>
                                  {order.ingredient?.name ?? '-'}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  {order.orderedQty ?? order.quantity} {order.ingredient?.unit ?? ''} · {order.orderedAt ? new Date(order.orderedAt).toLocaleDateString() : '-'}
                                </Typography>
                                {(() => {
                                  const f = flags[order.id];
                                  if (!f) return null;
                                  const rv = REVIEW[f.recommendation] ?? { label: '', color: '#6B7684', bg: '#F2F4F6' };
                                  return (
                                    <Tooltip arrow title={
                                      <Box sx={{ whiteSpace: 'pre-wrap' }}>
                                        {f.rationale}
                                        {(f.flags ?? []).map((x: any) => `\n• ${x.detail} (+${x.points})`).join('')}
                                        {'\n규칙 기반 점수이며 확률이 아닙니다. 판단은 관리자가 합니다.'}
                                      </Box>
                                    }>
                                      <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, mt: 0.5, px: 0.9, py: 0.2, borderRadius: '6px', cursor: 'help',
                                        fontSize: 11.5, fontWeight: 800, color: rv.color, bgcolor: rv.bg }}>
                                        <IconifyIcon icon="mingcute:sparkles-line" width={12} />AI {f.score}점 · {rv.label}
                                      </Box>
                                    </Tooltip>
                                  );
                                })()}
                              </Box>
                              <Stack direction="row" gap={1}>
                                <Button size="small" variant="contained" color="primary"
                                  onClick={async () => {
                                    try {
                                      await orderService.approve(order.id);
                                      setPendingOrders(prev => prev.filter(o => o.id !== order.id));
                                      setSuccess('발주가 승인되었습니다.');
                                    } catch { setError('승인에 실패했습니다.'); }
                                  }}
                                  sx={{ borderRadius: 2, fontSize: 12 }}>
                                  승인
                                </Button>
                                <Button size="small" variant="outlined" color="error"
                                  onClick={async () => {
                                    try {
                                      await orderService.updateStatus(order.id, 'REJECTED');
                                      setPendingOrders(prev => prev.filter(o => o.id !== order.id));
                                      setSuccess('발주가 거절되었습니다.');
                                    } catch { setError('거절에 실패했습니다.'); }
                                  }}
                                  sx={{ borderRadius: 2, fontSize: 12 }}>
                                  거절
                                </Button>
                              </Stack>
                            </Stack>
                          </Paper>
                        ))}
                      </Stack>
                    )}
                  </>
                )}
              </Box>
            </Paper>
          )}
        </Grid>
      </Grid>
    </Stack>
  );
};

export default StoreManagement;
