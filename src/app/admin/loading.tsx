export default function AdminLoading() {
  return (
    <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="Loading workspace">
      <div className="h-24 rounded-2xl bg-slate-200/80 border border-slate-200" />
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={n} className="h-24 rounded-xl bg-white border border-slate-200 p-4 space-y-2">
            <div className="h-3 w-16 rounded bg-slate-200" />
            <div className="h-6 w-14 rounded bg-slate-200" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="h-64 rounded-2xl bg-white border border-slate-200" />
        <div className="h-64 rounded-2xl bg-white border border-slate-200" />
      </div>
    </div>
  );
}
