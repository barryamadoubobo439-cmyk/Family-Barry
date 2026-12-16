export default function Loading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Chargement">
      <div className="flex items-center gap-3.5">
        <div className="skeleton h-12 w-12" />
        <div className="space-y-2">
          <div className="skeleton h-3 w-24" />
          <div className="skeleton h-7 w-52" />
        </div>
      </div>
      <div className="skeleton h-40 rounded-[2rem]" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-28 rounded-3xl" />
        ))}
      </div>
      <div className="skeleton h-56 rounded-3xl" />
    </div>
  );
}
