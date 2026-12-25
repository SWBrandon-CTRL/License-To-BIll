import { useCallback, useRef, useState } from 'react';
import { formatIpcError } from '../utils/formatIpcError';

export interface PdfPreviewMeta {
  title: string;
  subtitle?: string;
  badgeText?: string;
}

export interface PdfPreviewState extends PdfPreviewMeta {
  isOpen: boolean;
  pdfBytes: Uint8Array | null;
  loading: boolean;
  error: string | null;
  exporting: boolean;
}

const INITIAL_STATE: PdfPreviewState = {
  isOpen: false,
  title: 'Invoice Preview',
  subtitle: undefined,
  badgeText: undefined,
  pdfBytes: null,
  loading: false,
  error: null,
  exporting: false,
};

export function usePdfPreview() {
  const [state, setState] = useState<PdfPreviewState>(INITIAL_STATE);
  const requestIdRef = useRef(0);

  const closePreview = useCallback(() => {
    requestIdRef.current += 1;
    setState(INITIAL_STATE);
  }, []);

  const openPreview = useCallback(
    async (meta: PdfPreviewMeta, loader: () => Promise<Uint8Array>) => {
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;
      setState({
        isOpen: true,
        title: meta.title,
        subtitle: meta.subtitle,
        badgeText: meta.badgeText,
        pdfBytes: null,
        loading: true,
        error: null,
        exporting: false,
      });

      try {
        const bytes = await loader();
        if (requestIdRef.current !== requestId) return;
        setState((prev) => (prev.isOpen ? { ...prev, pdfBytes: bytes, loading: false } : prev));
      } catch (err) {
        if (requestIdRef.current !== requestId) return;
        setState((prev) =>
          prev.isOpen
            ? {
                ...prev,
                loading: false,
                error: formatIpcError(err, 'Failed to render PDF preview.'),
              }
            : prev,
        );
      }
    },
    [],
  );

  const runExport = useCallback(
    async (exporter: () => Promise<void>) => {
      setState((prev) => (prev.isOpen ? { ...prev, exporting: true } : prev));
      try {
        await exporter();
      } finally {
        setState((prev) => (prev.isOpen ? { ...prev, exporting: false } : prev));
      }
    },
    [],
  );

  return {
    preview: state,
    openPreview,
    closePreview,
    runExport,
  };
}
