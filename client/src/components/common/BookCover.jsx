import React, { useState, useEffect } from 'react';
import { BookOpen } from 'lucide-react';

export const BookCover = ({ src, alt, className = '', iconClassName = 'w-10 h-10' }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-slate-200 via-indigo-100/80 to-cyan-100/70 dark:from-slate-800 dark:via-indigo-950/70 dark:to-slate-900 select-none ${className}`}
      >
        <div className="w-14 h-14 rounded-2xl bg-white/70 dark:bg-white/10 backdrop-blur-md border border-white/60 dark:border-white/10 flex items-center justify-center mb-2.5 shadow-sm">
          <BookOpen className={`${iconClassName} text-brand-500 dark:text-brand-300`} />
        </div>
        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 line-clamp-2 max-w-[85%]">
          {alt || 'Book Cover'}
        </span>
        <span className="text-[9px] uppercase tracking-widest text-slate-400 mt-1">
          No Cover Image
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
};

export default BookCover;
