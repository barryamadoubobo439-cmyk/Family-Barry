export default function Loading() {
  return (
    <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Chargement">
      <div className="h-8 w-48 rounded-lg bg-stone-200" />
      <div className="h-24 rounded-2xl bg-stone-200" />
      <div className="h-48 rounded-2xl bg-stone-200" />
    </div>
  );
}
