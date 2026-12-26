import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';

import { Image } from '@client/src/components/ui/image';

export interface LightboxImage {
  url: string;
  alt: string;
  width?: number;
  height?: number;
}

interface ImageLightboxProps {
  open: boolean;
  images: LightboxImage[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

interface ViewportSize {
  width: number;
  height: number;
}

interface NaturalSize {
  width: number;
  height: number;
}

interface Offset {
  x: number;
  y: number;
}

interface ImageLoadState {
  url: string;
  natural: NaturalSize | null;
  displayLoaded: boolean;
}

interface OutgoingState {
  index: number;
  direction: 1 | -1;
  key: number;
}

const MIN_SCALE = 1;
const MAX_SCALE = 8;
const WHEEL_ZOOM_SENSITIVITY = 0.0015;
const WHEEL_SWITCH_LOCK_MS = 220;
const THUMB_WIDTH = 640;
const DISPLAY_MAX_WIDTH = 1920;
const THUMB_QUALITY = 80;
const DISPLAY_QUALITY = 90;
const ZERO_OFFSET: Offset = { x: 0, y: 0 };
const PROCESSABLE_SRC_PARTS = [
  '/runtime/api/v1/storage/object/',
  '/aily/api/v1/feisuda/attachments/',
  '/aily/api/v1/files/static/',
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isProcessableSrc(src: string): boolean {
  return PROCESSABLE_SRC_PARTS.some((part) => src.includes(part));
}

function applyProcessParam(src: string, processValue: string): string {
  const [pathAndQuery = '', hash] = src.split('#');
  const [base, query] = pathAndQuery.split('?');
  const params = new URLSearchParams(query);
  params.set('x-tos-process', `image/${processValue}`);
  return `${base}?${params.toString()}${hash ? `#${hash}` : ''}`;
}

function getThumbUrl(src: string): string {
  if (!isProcessableSrc(src)) return src;
  return applyProcessParam(
    src,
    `resize,w_${THUMB_WIDTH}/quality,Q_${THUMB_QUALITY}/format,webp`,
  );
}

function getDisplayUrl(src: string, originalWidth?: number): string {
  if (!isProcessableSrc(src)) return src;
  const needsResize = !originalWidth || originalWidth > DISPLAY_MAX_WIDTH;
  const resizePart = needsResize ? `resize,w_${DISPLAY_MAX_WIDTH}/` : '';
  return applyProcessParam(
    src,
    `${resizePart}quality,Q_${DISPLAY_QUALITY}/format,webp`,
  );
}

function getInitialNatural(image: LightboxImage | undefined): NaturalSize | null {
  if (!image?.width || !image?.height) return null;
  return { width: image.width, height: image.height };
}

function fitImageSize(natural: NaturalSize, viewport: ViewportSize): ViewportSize {
  const ratio = Math.min(viewport.width / natural.width, viewport.height / natural.height);
  return {
    width: natural.width * ratio,
    height: natural.height * ratio,
  };
}

function clampOffset(
  offset: Offset,
  scale: number,
  fit: ViewportSize,
  viewport: ViewportSize,
): Offset {
  const maxX = Math.max(0, (fit.width * scale - viewport.width) / 2);
  const maxY = Math.max(0, (fit.height * scale - viewport.height) / 2);
  return {
    x: clamp(offset.x, -maxX, maxX),
    y: clamp(offset.y, -maxY, maxY),
  };
}

function getSwitchDirection(prevIndex: number, nextIndex: number, total: number): 1 | -1 {
  if (total <= 1) return 1;
  return nextIndex === (prevIndex + 1) % total ? 1 : -1;
}

const ImageLightbox: React.FC<ImageLightboxProps> = ({
  open,
  images,
  index,
  onIndexChange,
  onClose,
}) => {
  const [viewport, setViewport] = useState<ViewportSize>(() => ({
    width: typeof window === 'undefined' ? 0 : window.innerWidth,
    height: typeof window === 'undefined' ? 0 : window.innerHeight,
  }));
  const [transformState, setTransformState] = useState<{
    url: string;
    scale: number;
    offset: Offset;
  }>({ url: '', scale: MIN_SCALE, offset: ZERO_OFFSET });
  const [imageState, setImageState] = useState<ImageLoadState>({
    url: '',
    natural: null,
    displayLoaded: false,
  });
  const [dragging, setDragging] = useState(false);
  const [spinnerUrl, setSpinnerUrl] = useState<string | null>(null);
  const [retainedThumbUrl, setRetainedThumbUrl] = useState<string | null>(null);
  const [displayErrorUrl, setDisplayErrorUrl] = useState<string | null>(null);
  const [outgoing, setOutgoing] = useState<OutgoingState | null>(null);
  const [enterDirection, setEnterDirection] = useState<0 | 1 | -1>(0);
  const [enterKey, setEnterKey] = useState(0);

  const stageRef = useRef<HTMLDivElement>(null);
  const scaleRef = useRef(MIN_SCALE);
  const offsetRef = useRef<Offset>(ZERO_OFFSET);
  const naturalRef = useRef<NaturalSize | null>(null);
  const currentUrlRef = useRef('');
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const wheelLockRef = useRef(false);
  const wheelLockTimerRef = useRef<number | null>(null);
  const preloadedRef = useRef<HTMLImageElement[]>([]);
  const wasOpenRef = useRef(false);
  const prevIndexRef = useRef(0);

  const safeIndex = images.length > 0 ? Math.min(Math.max(index, 0), images.length - 1) : 0;
  const current = images[safeIndex];
  const currentUrl = current?.url ?? '';
  currentUrlRef.current = currentUrl;

  const activeTransform =
    transformState.url === currentUrl ? transformState : { url: currentUrl, scale: MIN_SCALE, offset: ZERO_OFFSET };
  const scale = activeTransform.scale;
  const offset = activeTransform.offset;

  const natural = useMemo<NaturalSize | null>(() => {
    if (!current) return null;
    if (imageState.url === currentUrl && imageState.natural) return imageState.natural;
    return getInitialNatural(current);
  }, [current, currentUrl, imageState]);

  const isDisplayLoaded = imageState.url === currentUrl && imageState.displayLoaded;
  const displayReady = isDisplayLoaded && displayErrorUrl !== currentUrl;
  const showThumb = Boolean(
    current && (!displayReady || retainedThumbUrl === currentUrl),
  );
  const showSpinner = Boolean(
    current && !isDisplayLoaded && spinnerUrl === currentUrl,
  );
  const fit = useMemo(() => (natural ? fitImageSize(natural, viewport) : null), [natural, viewport]);
  const pannable = Boolean(
    fit &&
      (fit.width * scale > viewport.width + 0.5 || fit.height * scale > viewport.height + 0.5),
  );

  const applyTransform = useCallback((nextScale: number, nextOffset: Offset): void => {
    scaleRef.current = nextScale;
    offsetRef.current = nextOffset;
    setTransformState({ url: currentUrlRef.current, scale: nextScale, offset: nextOffset });
  }, []);

  const resetView = useCallback((): void => {
    applyTransform(MIN_SCALE, ZERO_OFFSET);
  }, [applyTransform]);

  const goToIndex = useCallback(
    (nextIndex: number): void => {
      if (images.length <= 1) return;
      const normalized = ((nextIndex % images.length) + images.length) % images.length;
      resetView();
      setDragging(false);
      dragRef.current = null;
      onIndexChange(normalized);
    },
    [images.length, onIndexChange, resetView],
  );

  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = open;

    if (!open) {
      prevIndexRef.current = safeIndex;
      setOutgoing(null);
      setEnterDirection(0);
      setSpinnerUrl(null);
      setRetainedThumbUrl(null);
      setDisplayErrorUrl(null);
      setDragging(false);
      dragRef.current = null;
      suppressClickRef.current = false;
      resetView();
      return;
    }

    if (!wasOpen) {
      prevIndexRef.current = safeIndex;
      setOutgoing(null);
      setEnterDirection(0);
      resetView();
      return;
    }

    const previousIndex = prevIndexRef.current;
    if (previousIndex !== safeIndex && images.length > 1) {
      const direction = getSwitchDirection(previousIndex, safeIndex, images.length);
      setOutgoing({ index: previousIndex, direction, key: Date.now() });
      setEnterDirection(direction);
      setEnterKey((value) => value + 1);
      const timer = window.setTimeout(() => setOutgoing(null), 240);
      prevIndexRef.current = safeIndex;
      resetView();
      setDragging(false);
      dragRef.current = null;
      suppressClickRef.current = false;
      return () => window.clearTimeout(timer);
    }
    prevIndexRef.current = safeIndex;
    resetView();
    setDragging(false);
    dragRef.current = null;
    suppressClickRef.current = false;
    return undefined;
  }, [images.length, open, resetView, safeIndex]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const updateViewport = (): void => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, [open]);

  useEffect(() => {
    const nextNatural = getInitialNatural(current);
    naturalRef.current = nextNatural;
    setDisplayErrorUrl(null);
    setRetainedThumbUrl(null);
    setSpinnerUrl(null);
  }, [current, currentUrl]);

  useEffect(() => {
    if (!open || !currentUrl) return;
    if (isDisplayLoaded) {
      setSpinnerUrl(null);
      return;
    }
    const url = currentUrl;
    const timer = window.setTimeout(() => setSpinnerUrl(url), 140);
    return () => window.clearTimeout(timer);
  }, [currentUrl, isDisplayLoaded, open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (images.length <= 1) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goToIndex(safeIndex - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        goToIndex(safeIndex + 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goToIndex, images.length, onClose, open, safeIndex]);

  useEffect(() => {
    if (!fit) return;
    const clamped = clampOffset(offsetRef.current, scaleRef.current, fit, viewport);
    if (clamped.x !== offsetRef.current.x || clamped.y !== offsetRef.current.y) {
      applyTransform(scaleRef.current, clamped);
    }
  }, [applyTransform, fit, viewport]);

  useEffect(() => {
    if (!open) return;
    const node = stageRef.current;
    if (!node) return;
    const handleWheel = (event: WheelEvent): void => {
      event.preventDefault();
      event.stopPropagation();

      if (event.ctrlKey) {
        const currentNatural = naturalRef.current;
        if (!currentNatural) return;
        const rect = node.getBoundingClientRect();
        const currentScale = scaleRef.current;
        const currentOffset = offsetRef.current;
        const factor = Math.exp(-event.deltaY * WHEEL_ZOOM_SENSITIVITY);
        const nextScale = clamp(currentScale * factor, MIN_SCALE, MAX_SCALE);
        if (Math.abs(nextScale - currentScale) < 0.001) return;
        const currentFit = fitImageSize(currentNatural, {
          width: rect.width,
          height: rect.height,
        });
        const pointerX = event.clientX - rect.left;
        const pointerY = event.clientY - rect.top;
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;
        const scaleRatio = nextScale / currentScale;
        const nextOffset = clampOffset(
          {
            x:
              pointerX -
              centerX -
              (pointerX - centerX - currentOffset.x) * scaleRatio,
            y:
              pointerY -
              centerY -
              (pointerY - centerY - currentOffset.y) * scaleRatio,
          },
          nextScale,
          currentFit,
          { width: rect.width, height: rect.height },
        );
        applyTransform(nextScale, nextOffset);
        return;
      }

      if (event.deltaY === 0 || images.length <= 1 || wheelLockRef.current) return;
      wheelLockRef.current = true;
      if (wheelLockTimerRef.current !== null) {
        window.clearTimeout(wheelLockTimerRef.current);
      }
      wheelLockTimerRef.current = window.setTimeout(() => {
        wheelLockRef.current = false;
        wheelLockTimerRef.current = null;
      }, WHEEL_SWITCH_LOCK_MS);
      const direction = event.deltaY > 0 ? 1 : -1;
      goToIndex(safeIndex + direction);
    };
    node.addEventListener('wheel', handleWheel, { passive: false });
    return () => node.removeEventListener('wheel', handleWheel);
  }, [applyTransform, goToIndex, images.length, open, safeIndex, viewport]);

  useEffect(
    () => () => {
      if (wheelLockTimerRef.current !== null) {
        window.clearTimeout(wheelLockTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (!open || !displayReady || images.length <= 1 || !current) return;
    const neighborIndexes = [
      (safeIndex - 1 + images.length) % images.length,
      (safeIndex + 1) % images.length,
    ];
    const urls = new Set<string>();
    neighborIndexes.forEach((neighborIndex) => {
      const neighbor = images[neighborIndex];
      if (!neighbor) return;
      urls.add(getThumbUrl(neighbor.url));
      urls.add(getDisplayUrl(neighbor.url, neighbor.width));
    });
    const preloadNodes = Array.from(urls).map((url) => {
      const image = new window.Image();
      image.decoding = 'async';
      image.src = url;
      return image;
    });
    preloadedRef.current = [...preloadedRef.current, ...preloadNodes].slice(-8);
  }, [current, displayReady, images, open, safeIndex]);

  const handleThumbLoad = useCallback(
    (event: React.SyntheticEvent<HTMLImageElement>): void => {
      const image = event.currentTarget;
      if (!image.naturalWidth || !image.naturalHeight) return;
      const nextNatural = { width: image.naturalWidth, height: image.naturalHeight };
      setImageState((prev) => {
        if (prev.url === currentUrlRef.current && prev.natural) return prev;
        naturalRef.current = nextNatural;
        return {
          url: currentUrlRef.current,
          natural: nextNatural,
          displayLoaded: prev.url === currentUrlRef.current ? prev.displayLoaded : false,
        };
      });
    },
    [],
  );

  const handleDisplayLoad = useCallback(
    (event: React.SyntheticEvent<HTMLImageElement>): void => {
      const image = event.currentTarget;
      if (!image.naturalWidth || !image.naturalHeight) return;
      const url = currentUrlRef.current;
      const nextNatural = { width: image.naturalWidth, height: image.naturalHeight };
      naturalRef.current = nextNatural;
      setImageState({ url, natural: nextNatural, displayLoaded: true });
      setRetainedThumbUrl(url);
      window.setTimeout(() => {
        setRetainedThumbUrl((prev) => (prev === url ? null : prev));
      }, 220);
    },
    [],
  );

  const handleDisplayError = useCallback((): void => {
    const url = currentUrlRef.current;
    setDisplayErrorUrl(url);
    setImageState((prev) => ({
      url,
      natural: prev.url === url ? prev.natural : naturalRef.current,
      displayLoaded: true,
    }));
    setSpinnerUrl(null);
  }, []);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>): void => {
      if (event.button !== 0 || !pannable || !fit) return;
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: offsetRef.current.x,
        originY: offsetRef.current.y,
        moved: false,
      };
      suppressClickRef.current = false;
      setDragging(true);
    },
    [fit, pannable],
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>): void => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId || !fit) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 3) {
        drag.moved = true;
        suppressClickRef.current = true;
        const stage = stageRef.current;
        if (stage && !stage.hasPointerCapture(event.pointerId)) {
          stage.setPointerCapture(event.pointerId);
        }
      }
      if (!drag.moved) return;
      const nextOffset = clampOffset(
        { x: drag.originX + dx, y: drag.originY + dy },
        scaleRef.current,
        fit,
        viewport,
      );
      applyTransform(scaleRef.current, nextOffset);
    },
    [applyTransform, fit, viewport],
  );

  const endDrag = useCallback((event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const stage = stageRef.current;
    if (stage?.hasPointerCapture(event.pointerId)) {
      stage.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    setDragging(false);
    if (drag.moved) {
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 50);
    }
  }, []);

  const handleStageClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>): void => {
      if (suppressClickRef.current) return;
      if (event.target === stageRef.current) onClose();
    },
    [onClose],
  );

  const handleStageDoubleClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>): void => {
      event.preventDefault();
      event.stopPropagation();
      if (suppressClickRef.current) return;
      const movedOrZoomed =
        scaleRef.current > MIN_SCALE + 0.001 ||
        Math.abs(offsetRef.current.x) > 0.5 ||
        Math.abs(offsetRef.current.y) > 0.5;
      if (movedOrZoomed) {
        resetView();
      } else {
        onClose();
      }
    },
    [onClose, resetView],
  );

  if (!open || !current || typeof document === 'undefined') return null;

  const imageStyle: React.CSSProperties = fit
    ? {
        width: fit.width,
        height: fit.height,
        maxWidth: 'none',
        maxHeight: 'none',
        transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
        transformOrigin: 'center center',
      }
    : {
        maxWidth: '100vw',
        maxHeight: '100vh',
        width: 'auto',
        height: 'auto',
      };

  const displayResizeWidth =
    current.width && current.width <= DISPLAY_MAX_WIDTH ? undefined : DISPLAY_MAX_WIDTH;
  const outgoingImage = outgoing ? images[outgoing.index] : null;
  const enterClass =
    enterDirection === 1
      ? 'aiqa-lightbox-enter-next'
      : enterDirection === -1
        ? 'aiqa-lightbox-enter-prev'
        : '';
  const exitClass = outgoing
    ? outgoing.direction === 1
      ? 'aiqa-lightbox-exit-next'
      : 'aiqa-lightbox-exit-prev'
    : '';

  return createPortal(
    <div
      ref={stageRef}
      role="dialog"
      aria-modal="true"
      aria-label="图片查看器"
      className="fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden bg-black select-none"
      style={{
        cursor: dragging ? 'grabbing' : 'grab',
        touchAction: 'none',
        overscrollBehavior: 'contain',
      }}
      onClick={handleStageClick}
      onDoubleClick={handleStageDoubleClick}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      {outgoingImage ? (
        <div
          key={`out-${outgoingImage.url}-${outgoing?.key ?? 0}`}
          className={`pointer-events-none absolute inset-0 flex items-center justify-center ${exitClass}`}
          data-lightbox-layer="outgoing"
        >
          <Image
            data-lightbox-layer="outgoing-thumb"
            src={outgoingImage.url}
            alt=""
            width={THUMB_WIDTH}
            breakpoints={[]}
            quality={THUMB_QUALITY}
            format="webp"
            draggable={false}
            className="pointer-events-none max-h-full max-w-full object-contain bg-transparent"
          />
        </div>
      ) : null}

      <div
        key={`${currentUrl}-${enterKey}`}
        className={`pointer-events-none absolute inset-0 flex items-center justify-center ${enterClass}`}
      >
        {showThumb ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Image
              data-lightbox-layer="thumb"
              src={current.url}
              alt={current.alt}
              width={THUMB_WIDTH}
              breakpoints={[]}
              quality={THUMB_QUALITY}
              format="webp"
              loading="eager"
              draggable={false}
              className="pointer-events-auto max-w-none shrink-0 bg-transparent"
              style={imageStyle}
              onLoad={handleThumbLoad}
            />
          </div>
        ) : null}

        <div
          className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-200 ${
            displayReady ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <Image
            data-lightbox-layer="display"
            src={current.url}
            alt={current.alt}
            width={displayResizeWidth}
            breakpoints={[]}
            quality={DISPLAY_QUALITY}
            format="webp"
            loading="eager"
            draggable={false}
            className="pointer-events-auto max-w-none shrink-0 bg-transparent"
            style={imageStyle}
            onLoad={handleDisplayLoad}
            onError={handleDisplayError}
          />
        </div>
      </div>

      {showSpinner ? (
        <Loader2
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 size-6 -translate-x-1/2 -translate-y-1/2 animate-spin text-white/80"
        />
      ) : null}
    </div>,
    document.body,
  );
};

export default ImageLightbox;
