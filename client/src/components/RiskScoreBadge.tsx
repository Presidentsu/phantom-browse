interface Props {
  score: number;
  size?: 'sm' | 'lg';
}

export default function RiskScoreBadge({ score, size = 'sm' }: Props) {
  let bg: string;
  let text: string;

  if (score >= 75) {
    bg = 'bg-red-900 border-red-700';
    text = 'text-red-300';
  } else if (score >= 50) {
    bg = 'bg-orange-900 border-orange-700';
    text = 'text-orange-300';
  } else if (score >= 25) {
    bg = 'bg-yellow-900 border-yellow-700';
    text = 'text-yellow-300';
  } else {
    bg = 'bg-green-900 border-green-700';
    text = 'text-green-300';
  }

  const sizeClasses = size === 'lg'
    ? 'px-3 py-1 text-lg font-bold'
    : 'px-2 py-0.5 text-xs font-medium';

  return (
    <span className={`inline-flex items-center rounded border ${bg} ${text} ${sizeClasses}`}>
      {score}
    </span>
  );
}
