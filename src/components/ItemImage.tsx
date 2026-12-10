import { useState } from 'react';
import { Package } from 'lucide-react';

interface ItemImageProps {
  src?: string;
  alt: string;
  aspectClass?: string;
  className?: string;
}

export function ItemImage({
  src,
  alt,
  aspectClass = 'aspect-[4/3]',
  className = '',
}: ItemImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${aspectClass} w-full bg-gradient-to-br from-slate-100 via-blue-50/70 to-slate-100 flex flex-col items-center justify-center px-4 text-center border-b border-slate-200/80 ${className}`}
      >
        <Package className="w-7 h-7 text-blue-700/60 mb-2" aria-hidden="true" />
        <span className="text-xs font-medium text-slate-600 line-clamp-2 max-w-[200px]">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <div className={`${aspectClass} w-full overflow-hidden bg-slate-100 ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.02]"
      />
    </div>
  );
}
