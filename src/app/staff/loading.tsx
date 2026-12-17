export default function StaffLoading() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex animate-pulse" aria-busy="true" aria-label="Loading Staff Workbench">
      <div className="hidden lg:block w-64 bg-[#0B192C] shrink-0" />
      <div className="flex-1 p-6 space-y-5">
        <div className="h-14 rounded-xl bg-white border border-slate-200" />
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-5 h-[520px] rounded-2xl bg-white border border-slate-200" />
          <div className="xl:col-span-7 h-[520px] rounded-2xl bg-white border border-slate-200" />
        </div>
      </div>
    </div>
  );
}
