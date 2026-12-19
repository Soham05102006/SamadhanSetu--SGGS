export default function CitizenLoading() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] animate-pulse" aria-busy="true" aria-label="Loading Citizen Portal">
      <div className="h-16 bg-[#0F213A] border-b border-slate-800" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-5">
        <div className="h-12 w-72 rounded-xl bg-slate-200/80" />
        <div className="h-96 rounded-2xl bg-white border border-[#E2E8F0]" />
      </div>
    </div>
  );
}
