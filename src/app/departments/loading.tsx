export default function DepartmentsLoading() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] animate-pulse" aria-busy="true" aria-label="Loading Department Directory">
      <div className="h-16 bg-[#0F213A] border-b border-slate-800" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-5">
        <div className="h-24 rounded-2xl bg-slate-200/80" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-44 rounded-2xl bg-white border border-[#E2E8F0]" />
          ))}
        </div>
      </div>
    </div>
  );
}
