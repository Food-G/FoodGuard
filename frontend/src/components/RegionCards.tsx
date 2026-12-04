import { Box, ButtonBase, Typography } from '@mui/material';
import { sidoLabel } from '../utils/regions';

export interface RegionCardItem { sido: string; value: number; sub?: string; alert?: boolean }

// 시·도별 요약 카드 한 줄. 누르면 그 지역으로 거르고, 다시 누르면 풀린다
const RegionCards = ({ items, selected, onSelect, unit, total }: {
  items: RegionCardItem[];
  selected: string;
  onSelect: (sido: string) => void;
  unit: string;
  total: { value: number; sub?: string };
}) => {
  const card = (key: string, title: string, value: number, sub: string | undefined, alert: boolean | undefined) => {
    const on = selected === key;
    return (
      <ButtonBase key={key || 'all'} onClick={() => onSelect(on ? '' : key)} aria-pressed={on}
        sx={{ display: 'block', textAlign: 'left', borderRadius: '14px', p: 1.75, transition: 'all .15s',
          bgcolor: on ? 'primary.main' : 'background.paper',
          border: '1px solid', borderColor: on ? 'primary.main' : alert ? 'warning.light' : 'divider',
          '&:hover': { borderColor: 'primary.main' } }}>
        <Typography noWrap sx={{ fontSize: 12.5, fontWeight: 700, color: on ? 'rgba(255,255,255,0.85)' : 'text.secondary' }}>{title}</Typography>
        <Typography sx={{ fontSize: 24, fontWeight: 900, lineHeight: 1.25, color: on ? '#fff' : 'text.primary' }}>
          {value}<Box component="span" sx={{ fontSize: 13, fontWeight: 700, ml: 0.25, opacity: 0.7 }}>{unit}</Box>
        </Typography>
        {sub && <Typography noWrap sx={{ fontSize: 11.5, fontWeight: 600, color: on ? 'rgba(255,255,255,0.85)' : alert ? 'warning.dark' : 'text.disabled' }}>{sub}</Typography>}
      </ButtonBase>
    );
  };
  return (
    <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
      {card('', '전체 지역', total.value, total.sub, false)}
      {items.map((it) => card(it.sido, sidoLabel(it.sido), it.value, it.sub, it.alert))}
    </Box>
  );
};

export default RegionCards;
