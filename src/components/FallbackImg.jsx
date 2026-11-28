import { useState } from 'react';

// <img> che, se il file non carica, passa a fallbackSrc e poi a fallback (un nodo, es. un'icona).
// Serve per le immagini 3D della 1.6 che il designer aggiunge un po' alla volta.
export default function FallbackImg({ src, fallbackSrc, fallback = null, alt = '', ...props }) {
  const [failed, setFailed] = useState([]);
  const current = [src, fallbackSrc].find((s) => s && !failed.includes(s));
  if (!current) return fallback;
  return (
    <img
      key={current}
      src={current}
      alt={alt}
      draggable={false}
      onError={() => setFailed((f) => [...f, current])}
      {...props}
    />
  );
}
