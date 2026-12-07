import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Images, X } from "lucide-react";
import { SPORT_IMAGE_POOLS } from "../../../lib/courtImages";

type HeroGalleryProps = {
  images: string[];
  courtName?: string;
  fallbackImages?: string[];
};

export function HeroGallery({ images, courtName = "Sân thể thao", fallbackImages }: HeroGalleryProps) {
  const safeFallbacks = useMemo(
    () => (fallbackImages?.length ? fallbackImages : [...SPORT_IMAGE_POOLS.default]),
    [fallbackImages]
  );

  // Deduplicate incoming URLs so we never artificially clone a single image into 5 identical tiles.
  const initialImages = useMemo(() => {
    const unique = Array.from(new Set(images.filter((url) => Boolean(url && url.trim()))));
    return unique.length ? unique : [safeFallbacks[0]];
  }, [images, safeFallbacks]);

  const [brokenUrls, setBrokenUrls] = useState<Record<string, string>>({});
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Reset error map & lightbox when switching between courts.
  useEffect(() => {
    setBrokenUrls({});
    setLightboxIndex(null);
  }, [initialImages]);

  const resolvedImages = useMemo(
    () => initialImages.map((url) => brokenUrls[url] ?? url),
    [initialImages, brokenUrls]
  );

  const handleImageError = useCallback(
    (originalUrl: string, index: number) => {
      setBrokenUrls((prev) => {
        if (prev[originalUrl]) return prev;
        const replacement = safeFallbacks[index % safeFallbacks.length] ?? SPORT_IMAGE_POOLS.default[0];
        if (replacement === originalUrl) return prev;
        return { ...prev, [originalUrl]: replacement };
      });
    },
    [safeFallbacks]
  );

  const totalCount = resolvedImages.length;
  const visibleCount = Math.min(totalCount, 5);
  const hiddenCount = Math.max(0, totalCount - visibleCount);

  const closeLightbox = useCallback(() => setLightboxIndex(null), []);
  const showPrev = useCallback(() => {
    setLightboxIndex((current) => (current === null ? null : (current - 1 + totalCount) % totalCount));
  }, [totalCount]);
  const showNext = useCallback(() => {
    setLightboxIndex((current) => (current === null ? null : (current + 1) % totalCount));
  }, [totalCount]);

  useEffect(() => {
    if (lightboxIndex === null) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeLightbox();
      if (totalCount > 1 && event.key === "ArrowLeft") showPrev();
      if (totalCount > 1 && event.key === "ArrowRight") showNext();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [lightboxIndex, closeLightbox, showPrev, showNext, totalCount]);

  return (
    <>
      <section className="relative" aria-label={`Thư viện ảnh ${courtName}`}>
        {visibleCount === 1 ? (
          <button
            type="button"
            onClick={() => setLightboxIndex(0)}
            className="group relative block h-[340px] w-full overflow-hidden rounded-[2rem] bg-slate-100 text-left sm:h-[440px] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <img
              src={resolvedImages[0]}
              alt={courtName}
              onError={() => handleImageError(initialImages[0], 0)}
              className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.02]"
            />
          </button>
        ) : visibleCount === 2 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {resolvedImages.slice(0, 2).map((src, index) => (
              <button
                key={`${initialImages[index]}-${index}`}
                type="button"
                onClick={() => setLightboxIndex(index)}
                className="group relative h-[300px] overflow-hidden rounded-[1.75rem] bg-slate-100 text-left sm:h-[420px] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                <img
                  src={src}
                  alt={`${courtName} - ảnh ${index + 1}`}
                  loading={index === 0 ? "eager" : "lazy"}
                  onError={() => handleImageError(initialImages[index], index)}
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
              </button>
            ))}
          </div>
        ) : visibleCount === 3 ? (
          <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
            <button
              type="button"
              onClick={() => setLightboxIndex(0)}
              className="group relative h-[320px] overflow-hidden rounded-[2rem] bg-slate-100 text-left sm:h-[420px] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <img
                src={resolvedImages[0]}
                alt={`${courtName} - ảnh chính`}
                onError={() => handleImageError(initialImages[0], 0)}
                className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
              />
            </button>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
              {resolvedImages.slice(1, 3).map((src, offset) => {
                const index = offset + 1;
                return (
                  <button
                    key={`${initialImages[index]}-${index}`}
                    type="button"
                    onClick={() => setLightboxIndex(index)}
                    className="group relative h-[180px] overflow-hidden rounded-[1.5rem] bg-slate-100 text-left lg:h-[204px] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                  >
                    <img
                      src={src}
                      alt={`${courtName} - ảnh ${index + 1}`}
                      loading="lazy"
                      onError={() => handleImageError(initialImages[index], index)}
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        ) : visibleCount === 4 ? (
          <div className="grid gap-3 lg:grid-cols-[1.45fr_1fr]">
            <button
              type="button"
              onClick={() => setLightboxIndex(0)}
              className="group relative h-[320px] overflow-hidden rounded-[2rem] bg-slate-100 text-left sm:h-[420px] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <img
                src={resolvedImages[0]}
                alt={`${courtName} - ảnh chính`}
                onError={() => handleImageError(initialImages[0], 0)}
                className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
              />
            </button>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setLightboxIndex(1)}
                className="group relative col-span-2 h-[204px] overflow-hidden rounded-[1.5rem] bg-slate-100 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                <img
                  src={resolvedImages[1]}
                  alt={`${courtName} - ảnh 2`}
                  loading="lazy"
                  onError={() => handleImageError(initialImages[1], 1)}
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
              </button>
              {resolvedImages.slice(2, 4).map((src, offset) => {
                const index = offset + 2;
                return (
                  <button
                    key={`${initialImages[index]}-${index}`}
                    type="button"
                    onClick={() => setLightboxIndex(index)}
                    className="group relative h-[180px] overflow-hidden rounded-[1.5rem] bg-slate-100 text-left sm:h-[204px] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                  >
                    <img
                      src={src}
                      alt={`${courtName} - ảnh ${index + 1}`}
                      loading="lazy"
                      onError={() => handleImageError(initialImages[index], index)}
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-[1.45fr_1fr]">
            <button
              type="button"
              onClick={() => setLightboxIndex(0)}
              className="group relative h-[320px] overflow-hidden rounded-[2rem] bg-slate-100 text-left sm:h-[420px] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <img
                src={resolvedImages[0]}
                alt={`${courtName} - ảnh chính`}
                onError={() => handleImageError(initialImages[0], 0)}
                className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
              />
            </button>
            <div className="grid grid-cols-2 gap-3">
              {resolvedImages.slice(1, 5).map((src, offset) => {
                const index = offset + 1;
                const isLastTile = offset === 3;
                return (
                  <button
                    key={`${initialImages[index]}-${index}`}
                    type="button"
                    onClick={() => setLightboxIndex(index)}
                    className="group relative h-[160px] overflow-hidden rounded-[1.5rem] bg-slate-100 text-left sm:h-[204px] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                  >
                    <img
                      src={src}
                      alt={`${courtName} - ảnh ${index + 1}`}
                      loading="lazy"
                      onError={() => handleImageError(initialImages[index], index)}
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                    {isLastTile && hiddenCount > 0 && (
                      <span className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/55 text-white backdrop-blur-[1px] transition group-hover:bg-slate-950/65">
                        <span className="text-2xl font-black">+{hiddenCount}</span>
                        <span className="mt-0.5 text-xs font-bold">Xem thêm ảnh</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {totalCount > 1 && (
          <button
            type="button"
            onClick={() => setLightboxIndex(0)}
            className="absolute bottom-4 right-4 inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-white/95 px-4 py-2 text-sm font-black text-slate-900 shadow-lg backdrop-blur transition hover:bg-white hover:text-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <Images className="h-4 w-4 text-emerald-700" />
            Xem tất cả {totalCount} ảnh
          </button>
        )}
      </section>

      <AnimatePresence>
        {lightboxIndex !== null && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`Xem ảnh ${courtName}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={closeLightbox}
            className="fixed inset-0 z-[100] flex flex-col bg-slate-950/92 text-white backdrop-blur-md"
          >
            {/* Top bar */}
            <div
              onClick={(event) => event.stopPropagation()}
              className="flex items-center justify-between gap-4 border-b border-white/10 px-4 py-3.5 sm:px-6"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-black sm:text-base">{courtName}</p>
                <p className="text-xs font-semibold text-slate-300">
                  Ảnh {lightboxIndex + 1} / {totalCount}
                </p>
              </div>
              <button
                type="button"
                onClick={closeLightbox}
                aria-label="Đóng xem ảnh"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Main stage */}
            <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 py-6 sm:px-16">
              {totalCount > 1 && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    showPrev();
                  }}
                  aria-label="Ảnh trước"
                  className="absolute left-3 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25 sm:left-5"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
              )}

              <motion.img
                key={resolvedImages[lightboxIndex]}
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.18 }}
                src={resolvedImages[lightboxIndex]}
                alt={`${courtName} - ảnh ${lightboxIndex + 1}`}
                onClick={(event) => event.stopPropagation()}
                onError={() => handleImageError(initialImages[lightboxIndex], lightboxIndex)}
                className="max-h-[72vh] max-w-full rounded-2xl object-contain shadow-2xl"
              />

              {totalCount > 1 && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    showNext();
                  }}
                  aria-label="Ảnh tiếp theo"
                  className="absolute right-3 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25 sm:right-5"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              )}
            </div>

            {/* Thumbnail strip */}
            {totalCount > 1 && (
              <div
                onClick={(event) => event.stopPropagation()}
                className="border-t border-white/10 px-4 py-3 sm:px-6"
              >
                <div className="mx-auto flex max-w-4xl items-center justify-center gap-2 overflow-x-auto pb-1">
                  {resolvedImages.map((src, index) => (
                    <button
                      key={`thumb-${initialImages[index]}-${index}`}
                      type="button"
                      onClick={() => setLightboxIndex(index)}
                      aria-label={`Chọn ảnh ${index + 1}`}
                      className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-xl transition ${
                        index === lightboxIndex
                          ? "ring-2 ring-emerald-400 ring-offset-2 ring-offset-slate-950"
                          : "opacity-55 hover:opacity-90"
                      }`}
                    >
                      <img
                        src={src}
                        alt={`${courtName} thu nhỏ ${index + 1}`}
                        onError={() => handleImageError(initialImages[index], index)}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
