import { useState } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { TOSS } from './TossUI';

// 발주 5단계 고리 (점주 식자재 발주·본사 발주 관리가 함께 쓴다)
// 발주 단계 (고리의 칸). 지금 단계 = 이미 지난 칸 수
export const STEPS = ['요청', '승인', '발송', '기사 수령', '입고'];
export const STEP_OF: Record<string, number> = { REQUESTED: 1, APPROVED: 2, HQ_SENT: 3, DRIVER_RECEIVED: 4, DONE: 5 };
export const WAITING_FOR: Record<string, string> = { REQUESTED: '승인 대기', APPROVED: '발송 대기', HQ_SENT: '기사 수령 대기', DRIVER_RECEIVED: '검수 대기' };

// "3시간째", "2일째" (마지막 단계가 지난 뒤 얼마나 기다렸는지)
export const elapsed = (from: Date | null) => {
  if (!from) return '';
  const min = Math.max(0, Math.floor((Date.now() - from.getTime()) / 60000));
  if (min < 60) return `${min}분째`;
  if (min < 60 * 24) return `${Math.floor(min / 60)}시간째`;
  return `${Math.floor(min / 1440)}일째`;
};
export const fmt = (d: Date | null) => (d ? `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '');

// 칸으로 나뉜 고리: 지난 단계는 진하게, 지금 기다리는 칸은 옅게, 남은 칸은 회색
// 칸으로 나뉜 고리. 칸에 마우스를 올리거나(휴대폰은 누르면) 그 칸이 굵어지고, 옆 글자가 그 단계 이름·시각으로 바뀐다
export const StepRing = ({ done, color, track, hovered, onHover, size = 56 }: {
  done: number; color: string; track: string; hovered: number | null; onHover: (i: number | null) => void; size?: number;
}) => {
  const r = (size - 10) / 2;
  const c = 2 * Math.PI * r;
  const gap = 6;
  const seg = c / STEPS.length - gap;
  const dash = (i: number) => ({ strokeDasharray: `${seg} ${c - seg}`, strokeDashoffset: -(i * (c / STEPS.length)) - gap / 2 });
  return (
    <Box sx={{ position: 'relative', width: size, height: size, flexShrink: 0 }} onMouseLeave={() => onHover(null)}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)', overflow: 'visible' }} role="img"
        aria-label={STEPS.map((st, i) => `${i + 1} ${st}${i < done ? ' 완료' : ''}`).join(', ')}>
        {STEPS.map((step, i) => (
          <circle key={step} cx={size / 2} cy={size / 2} r={r} fill="none" strokeLinecap="round"
            strokeWidth={hovered === i ? 9 : 6}
            stroke={i < done ? color : i === done ? `${color}66` : track}
            opacity={hovered === null || hovered === i ? 1 : 0.45}
            style={{ transition: 'stroke-width .15s, opacity .15s', pointerEvents: 'none' }}
            {...dash(i)} />
        ))}
        {/* 칸이 얇아 맞히기 어려우니, 보이지 않는 두꺼운 칸으로 마우스·터치를 받는다 */}
        {STEPS.map((step, i) => (
          <circle key={`hit-${step}`} cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={16} stroke="transparent"
            style={{ cursor: 'pointer', pointerEvents: 'stroke' }} {...dash(i)}
            onMouseEnter={() => onHover(i)} onClick={(e) => { e.stopPropagation(); onHover(hovered === i ? null : i); }} />
        ))}
      </svg>
      <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
        <Typography sx={{ fontSize: 13, fontWeight: 800, color }}>{hovered === null ? `${done}/${STEPS.length}` : hovered + 1}</Typography>
      </Box>
    </Box>
  );
};

// 타일 머리줄: 고리 + 지금 단계(기본) 또는 가리킨 단계의 이름·시각
export const RingHeader = ({ done, times, status, color, solid, demo = null, touch }: {
  done: number; times: (Date | null)[]; status: string; color: string; solid: boolean; demo?: number | null; touch: boolean;
}) => {
  const [pointed, setPointed] = useState<number | null>(null);
  const hovered = demo ?? pointed;
  const ringColor = solid ? '#FFFFFF' : color;
  const sub = solid ? 'rgba(255,255,255,0.85)' : TOSS.sub;
  const stateOf = (i: number) => (i < done ? `${fmt(times[i]) || ''} 완료`.trim() : i === done ? '지금 기다리는 중' : '아직');
  return (
    <Stack direction="row" alignItems="center" gap={1.25}>
      {/* ring-wrap: 타일에 마우스가 들어오면 살짝 커진다 (가리킬 수 있다는 신호) */}
      <Box className="ring-wrap" sx={{ transition: 'transform .2s', transformOrigin: 'center' }}>
        <StepRing done={done} color={ringColor} track={solid ? 'rgba(255,255,255,0.25)' : 'rgba(15,30,50,0.1)'}
          hovered={hovered} onHover={setPointed} />
      </Box>
      <Box sx={{ minWidth: 0 }}>
        {hovered === null ? (
          <>
            <Typography sx={{ fontSize: 14, fontWeight: 800, color: ringColor }}>{WAITING_FOR[status]}</Typography>
            <Typography sx={{ fontSize: 12, color: sub }}>{elapsed(times[done - 1])}</Typography>
            <Typography className="ring-hint" sx={{ fontSize: 11, fontWeight: 600, color: sub, opacity: 0, height: 0, overflow: 'hidden', transition: 'opacity .2s' }}>
              {touch ? '칸을 눌러 보세요' : '칸을 가리켜 보세요'}
            </Typography>
          </>
        ) : (
          <>
            <Typography sx={{ fontSize: 14, fontWeight: 800, color: ringColor }}>{hovered + 1}. {STEPS[hovered]}</Typography>
            <Typography sx={{ fontSize: 12, color: sub }}>{stateOf(hovered)}</Typography>
          </>
        )}
      </Box>
    </Stack>
  );
};

