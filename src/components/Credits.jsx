const out = { target: '_blank', rel: 'noopener noreferrer' };

/** Photographer and licence of a star photo. */
export function PhotoCredit({ credit, className = '' }) {
  if (!credit?.page) return null;
  return (
    <a className={`photo-credit ${className}`} href={credit.page} {...out} onClick={(e) => e.stopPropagation()}>
      Photo: {credit.by}{credit.license ? ` · ${credit.license}` : ''}
    </a>
  );
}
