import { useState } from 'react';
import { Box, Button, ButtonBase, Popover, Stack, Typography, useTheme } from '@mui/material';
import IconifyIcon from './base/IconifyIcon';
import { EMPTY_REGION, KOREA_REGIONS, Region, SIDO_GROUPS, sidoLabel } from '../utils/regions';

// 지역 메뉴 (여기어때·야놀자식 2단 + 네이버 부동산식 경로):
// 왼쪽 시·도 목록(특별시·광역시 / 도)에 마우스를 올리면 오른쪽에 그 안의 시·군·구가 칩으로 뜬다.
// 구가 있는 시(수원시·창원시…)는 누르면 그 안의 구로 들어가고, 위 경로로 돌아온다.
const RegionPicker = ({ value, onChange, count }: {
  value: Region;
  onChange: (v: Region) => void;
  count?: (r: Region) => number;
}) => {
  const theme = useTheme();
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [sido, setSido] = useState('서울');
  const [sigun, setSigun] = useState(''); // 구로 들어간 시
  const open = Boolean(anchorEl);
  const green = theme.palette.primary.main;

  const pick = (v: Region) => { onChange(v); setAnchorEl(null); };
  const label = !value.sido ? '전체 지역' : [sidoLabel(value.sido), value.sigun, value.sgg].filter(Boolean).join(' ');
  const n = (r: Region) => count?.(r);

  // 오른쪽 칩: 들어간 시가 있으면 그 시의 구, 아니면 시·도의 시·군·구
  const chips: { name: string; region: Region; more: boolean }[] = sigun
    ? (KOREA_REGIONS[sido]?.[sigun] ?? []).map((g) => ({ name: g, region: { sido, sigun, sgg: g }, more: false }))
    : Object.keys(KOREA_REGIONS[sido] ?? {}).map((g) => ({
      name: g, region: { sido, sigun: g, sgg: '' }, more: (KOREA_REGIONS[sido]?.[g] ?? []).length > 0,
    }));
  const allOf: Region = { sido, sigun, sgg: '' };
  const same = (a: Region, b: Region) => a.sido === b.sido && a.sigun === b.sigun && a.sgg === b.sgg;

  const chip = (text: string, r: Region, onClick: () => void, more = false, strong = false) => {
    const c = n(r);
    const on = same(value, r);
    return (
      <ButtonBase key={text} onClick={onClick}
        sx={{ justifyContent: 'space-between', gap: 0.75, px: 1.25, py: 0.9, borderRadius: '10px', fontSize: 13.5, textAlign: 'left',
          fontWeight: on || strong ? 800 : 500, color: on ? '#fff' : c === 0 ? 'text.disabled' : 'text.primary',
          bgcolor: on ? green : strong ? `${green}10` : '#F4F6F8', transition: 'background .12s',
          '&:hover': { bgcolor: on ? green : `${green}1F` } }}>
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text}</Box>
        <Stack direction="row" alignItems="center" gap={0.25} sx={{ flexShrink: 0 }}>
          {c !== undefined && c > 0 && (
            <Box component="span" sx={{ fontSize: 11.5, fontWeight: 800, color: on ? '#fff' : green }}>{c}</Box>
          )}
          {more && <IconifyIcon icon="mingcute:right-line" width={12} />}
        </Stack>
      </ButtonBase>
    );
  };

  return (
    <>
      <Button variant={value.sido ? 'contained' : 'outlined'} size="small" disableElevation
        onClick={(e) => { setAnchorEl(e.currentTarget); setSido(value.sido && value.sido in KOREA_REGIONS ? value.sido : '서울'); setSigun(value.sgg ? value.sigun : ''); }}
        startIcon={<IconifyIcon icon="mingcute:location-line" width={15} />}
        endIcon={<IconifyIcon icon={open ? 'mingcute:up-line' : 'mingcute:down-line'} width={13} />}
        sx={{ minWidth: 150, height: 38, justifyContent: 'space-between', fontSize: 13.5, borderRadius: '10px' }}>
        {label}
      </Button>

      <Popover open={open} anchorEl={anchorEl} onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        PaperProps={{ sx: { mt: 0.75, width: { xs: 'calc(100vw - 32px)', sm: 600 }, borderRadius: '16px', overflow: 'hidden',
          border: `1px solid ${theme.palette.divider}`, boxShadow: '0 16px 40px rgba(15,30,50,0.16)' } }}>
        <Stack direction="row" sx={{ height: 420 }}>
          {/* 왼쪽: 시·도 */}
          <Box sx={{ width: 168, flexShrink: 0, overflowY: 'auto', bgcolor: '#F7F8FA', py: 1 }}>
            {SIDO_GROUPS.map((g) => (
              <Box key={g.title}>
                <Typography sx={{ px: 2, pt: 1, pb: 0.5, fontSize: 11.5, fontWeight: 800, color: 'text.secondary' }}>{g.title}</Typography>
                {g.items.map(({ short, full }) => {
                  const on = sido === short;
                  const c = n({ sido: short, sigun: '', sgg: '' });
                  return (
                    <Box key={short} onMouseEnter={() => { setSido(short); setSigun(''); }} onClick={() => { setSido(short); setSigun(''); }}
                      sx={{ px: 2, py: 0.85, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                        fontSize: 13.5, fontWeight: on ? 800 : 500, color: on ? green : c === 0 ? 'text.disabled' : 'text.primary',
                        bgcolor: on ? '#FFFFFF' : 'transparent', borderLeft: `3px solid ${on ? green : 'transparent'}` }}>
                      {full}
                      {c !== undefined && c > 0 && <Box component="span" sx={{ fontSize: 11.5, fontWeight: 800, color: green }}>{c}</Box>}
                    </Box>
                  );
                })}
              </Box>
            ))}
          </Box>

          {/* 오른쪽: 경로 + 칩 */}
          <Stack sx={{ flex: 1, minWidth: 0 }}>
            <Stack direction="row" alignItems="center" gap={0.75} sx={{ px: 2, py: 1.5, borderBottom: `1px solid ${theme.palette.divider}` }}>
              <ButtonBase onClick={() => pick(EMPTY_REGION)} sx={{ fontSize: 13, fontWeight: 700, color: 'text.secondary', borderRadius: '6px', px: 0.5 }}>전국</ButtonBase>
              <IconifyIcon icon="mingcute:right-line" width={12} color={theme.palette.text.disabled} />
              <ButtonBase onClick={() => setSigun('')} sx={{ fontSize: 13, fontWeight: sigun ? 700 : 800, color: sigun ? 'text.secondary' : 'text.primary', borderRadius: '6px', px: 0.5 }}>
                {sidoLabel(sido)}
              </ButtonBase>
              {sigun && <>
                <IconifyIcon icon="mingcute:right-line" width={12} color={theme.palette.text.disabled} />
                <Typography sx={{ fontSize: 13, fontWeight: 800 }}>{sigun}</Typography>
              </>}
            </Stack>
            <Box sx={{ p: 1.5, overflowY: 'auto', display: 'grid', gap: 0.75, alignContent: 'start',
              gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))' }}>
              {chip(`${sigun || sidoLabel(sido)} 전체`, allOf, () => pick(allOf), false, true)}
              {chips.map((c) => chip(c.name, c.region, () => (c.more ? setSigun(c.name) : pick(c.region)), c.more))}
            </Box>
          </Stack>
        </Stack>
      </Popover>
    </>
  );
};

export default RegionPicker;
