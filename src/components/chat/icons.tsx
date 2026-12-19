/* Icônes de la messagerie (traits simples, taille via className). */

type P = { className?: string; "aria-label"?: string };
/** Icône décorative, ou annoncée par les lecteurs d'écran si elle porte un libellé. */
const a11y = (p: P) => (p["aria-label"] ? { role: "img", "aria-label": p["aria-label"] } : { "aria-hidden": true });
const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export const PlayIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} fill="currentColor">
    <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.2-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z" />
  </svg>
);

export const PauseIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} fill="currentColor">
    <rect x="6" y="4.5" width="4" height="15" rx="1.2" />
    <rect x="14" y="4.5" width="4" height="15" rx="1.2" />
  </svg>
);

export const SendIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} fill="currentColor">
    <path d="M3.4 20.4 21 12.9a1 1 0 0 0 0-1.84L3.4 3.6a.99.99 0 0 0-1.38 1.18L4 11l9 1-9 1-1.98 6.22a.99.99 0 0 0 1.38 1.18z" />
  </svg>
);

export const MicIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} {...stroke}>
    <rect x="9" y="2.5" width="6" height="12" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3.5M8.5 21.5h7" />
  </svg>
);

export const CameraIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} {...stroke}>
    <path d="M4 7.5h3l1.6-2.4a1.5 1.5 0 0 1 1.25-.6h4.3a1.5 1.5 0 0 1 1.25.6L17 7.5h3a1.5 1.5 0 0 1 1.5 1.5v9.5A1.5 1.5 0 0 1 20 20H4a1.5 1.5 0 0 1-1.5-1.5V9A1.5 1.5 0 0 1 4 7.5z" />
    <circle cx="12" cy="13.3" r="3.6" />
  </svg>
);

export const GalleryIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} {...stroke}>
    <rect x="3" y="3.5" width="18" height="17" rx="2.5" />
    <circle cx="8.5" cy="9" r="1.8" />
    <path d="m21 15.5-4.6-4.6a1.5 1.5 0 0 0-2.1 0L5 20.2" />
  </svg>
);

export const PlusIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} {...stroke}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const TrashIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} {...stroke}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" />
  </svg>
);

export const CloseIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} {...stroke}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const ArrowDownIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} {...stroke}>
    <path d="M12 5v14M6 13l6 6 6-6" />
  </svg>
);

export const CheckIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} {...stroke}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);

export const ClockIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} {...stroke}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);

export const AlertIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} {...stroke}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.5M12 16.5v.01" />
  </svg>
);

export const RotateIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} {...stroke}>
    <path d="M20 11a8 8 0 1 0-2.34 5.66" />
    <path d="M20 4v7h-7" />
  </svg>
);

export const FileIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} {...stroke}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5" />
  </svg>
);

export const DownloadIcon = (props: P) => (
  <svg viewBox="0 0 24 24" className={props.className} {...a11y(props)} {...stroke}>
    <path d="M12 4v11" />
    <path d="m7 10 5 5 5-5" />
    <path d="M5 20h14" />
  </svg>
);
