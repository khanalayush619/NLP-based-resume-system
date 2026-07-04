function Skeleton({ className = "", lines = 1 }) {
  return (
    <div className={`animate-pulse ${className}`}>
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className="bg-gray-200 rounded"
          style={{
            height: "16px",
            width: `${Math.max(40, 100 - i * 15)}%`,
            marginBottom: i < lines - 1 ? "12px" : "0",
          }}
        />
      ))}
    </div>
  );
}

function CardSkeleton() {
  return (
    <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
      <div className="flex justify-between items-start">
        <div className="flex-1 space-y-3">
          <div className="h-5 bg-gray-200 rounded w-3/4 animate-pulse" />
          <div className="h-4 bg-gray-200 rounded w-1/2 animate-pulse" />
          <div className="flex gap-2">
            <div className="h-6 bg-gray-200 rounded-full w-16 animate-pulse" />
            <div className="h-6 bg-gray-200 rounded-full w-20 animate-pulse" />
            <div className="h-6 bg-gray-200 rounded-full w-14 animate-pulse" />
          </div>
        </div>
        <div className="h-12 w-16 bg-gray-200 rounded-xl animate-pulse ml-4" />
      </div>
    </div>
  );
}

function StatsCardSkeleton() {
  return (
    <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
      <div className="h-8 bg-gray-200 rounded w-12 animate-pulse mb-2" />
      <div className="h-4 bg-gray-200 rounded w-20 animate-pulse" />
    </div>
  );
}

export { Skeleton, CardSkeleton, StatsCardSkeleton };
