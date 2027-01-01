export function CounterBox({
  label,
  value,
  sublabel,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
}) {
  return (
    <div
      className="bg-zinc-950/60 border border-zinc-800 p-2 rounded-lg text-center"
      title={sublabel}
    >
      <p className="text-[9px] text-zinc-500 uppercase tracking-wider">{label}</p>
      <p className="text-base font-bold text-zinc-100 mt-0.5">{value}</p>
      {sublabel && (
        <p className="text-[8px] text-violet-300 truncate mt-0.5">{sublabel}</p>
      )}
    </div>
  );
}
