import type { ItemId } from '../game/types';

/**
 * Hand-crafted inline SVG icons matched 1-to-1 with in-world 3D props & tools.
 * Each uses a crisp dark outer silhouette, structural detail, and warm highlight.
 */
export function ItemSvgIcon({ id, className = 'w-6 h-6' }: { id: ItemId; className?: string }) {
  switch (id) {
    case 'stone_axe':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M5 19L15 9" stroke="#2c1d11" strokeWidth="4.2" strokeLinecap="round" />
          <path d="M5 19L15 9" stroke="#a67549" strokeWidth="2.4" strokeLinecap="round" />
          <path
            d="M12.5 5.5C15.5 4 19 6 19.5 9.5C17 11.5 14 11.5 12 10L12.5 5.5Z"
            fill="#889299"
            stroke="#20262a"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M13 8.5L15.2 10.7" stroke="#d4b37a" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'small_knife':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M5 19L10 14" stroke="#2a1a10" strokeWidth="4" strokeLinecap="round" />
          <path d="M5 19L10 14" stroke="#99643c" strokeWidth="2.4" strokeLinecap="round" />
          <path
            d="M10.5 13.5L19 5C18.8 9.2 16.5 12.2 12.5 14.5L10.5 13.5Z"
            fill="#d0d8de"
            stroke="#222a30"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'fire_starter':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path
            d="M5 15.5L8.5 11.5L13 13.5L11 18.5L6.5 18.5L5 15.5Z"
            fill="#757d84"
            stroke="#1e2326"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M15 6C17.5 8.5 17.5 11 15 13.5C13.5 11.8 13.5 8.5 15 6Z"
            fill="#f59e0b"
            stroke="#592805"
            strokeWidth="1.2"
          />
          <path d="M12.5 7.5L10.5 5.5M18.5 7.5L20 6M18 12.5L20 13.5" stroke="#fcd34d" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'fishing_rod':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M4 20C9 15 13.5 9 18.5 4.5" stroke="#362210" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M4 20C9 15 13.5 9 18.5 4.5" stroke="#d9a65d" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M18.5 4.5V15.5C18.5 17.2 16.8 17.5 16.2 16.2" stroke="#e2e8f0" strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="9.2" cy="15.8" r="2.1" fill="#8b5a34" stroke="#26170b" strokeWidth="1.1" />
        </svg>
      );
    case 'fetch_stick':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M5 18L19 6" stroke="#2c1c0f" strokeWidth="4.4" strokeLinecap="round" />
          <path d="M5 18L19 6" stroke="#b98752" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M13 11L15.5 14" stroke="#b98752" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'roasting_stick':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M4 20L18 6" stroke="#2a1b0e" strokeWidth="3" strokeLinecap="round" />
          <path d="M4 20L18 6" stroke="#b58954" strokeWidth="1.6" strokeLinecap="round" />
          <ellipse cx="15" cy="9" rx="3.8" ry="2.1" transform="rotate(-45 15 9)" fill="#d4724a" stroke="#38190d" strokeWidth="1.2" />
        </svg>
      );
    case 'cooking_grill':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <ellipse cx="12" cy="11" rx="7.5" ry="4.5" stroke="#22282d" strokeWidth="2.8" />
          <ellipse cx="12" cy="11" rx="7.5" ry="4.5" stroke="#8a969e" strokeWidth="1.4" />
          <path d="M7 11H17M8.5 8.5H15.5M8.5 13.5H15.5" stroke="#9aa6ae" strokeWidth="1.2" />
          <path d="M7 14L5.5 20M17 14L18.5 20M12 15.5V20" stroke="#754c29" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'coconut':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <circle cx="12" cy="12.5" r="7" fill="#704a29" stroke="#26160a" strokeWidth="1.6" />
          <circle cx="10.2" cy="10.2" r="1.1" fill="#3a2310" />
          <circle cx="13.6" cy="10.4" r="1.1" fill="#3a2310" />
          <circle cx="11.9" cy="12.6" r="1.1" fill="#3a2310" />
        </svg>
      );
    case 'stone':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path
            d="M5 14.5C5 10.5 8 7.5 12.5 7.5C16.8 7.5 19.5 10.8 19 14.8C18.5 17.5 15.5 18.5 11.5 18.5C7.5 18.5 5 17.2 5 14.5Z"
            fill="#858e94"
            stroke="#22282b"
            strokeWidth="1.5"
          />
          <path d="M8.5 10.5C10.5 9.5 13.5 9.5 15.5 11" stroke="#b8c0c5" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case 'branch':
    case 'firewood':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <rect x="4" y="13" width="16" height="4.5" rx="2" fill="#82532f" stroke="#26150a" strokeWidth="1.4" />
          <rect x="6" y="8" width="13" height="4.2" rx="2" fill="#9a663d" stroke="#26150a" strokeWidth="1.4" />
        </svg>
      );
    case 'dry_leaves':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path
            d="M5 18C7 10 12 6 19 5C18 12 14 17 5 18Z"
            fill="#c99c47"
            stroke="#3d2a0d"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M6 17L16 8" stroke="#6b4a16" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'fishing_line':
    case 'fish_hook':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="6.5" stroke="#d8ceb7" strokeWidth="2.2" />
          <path d="M12 6V15C12 17.5 15.5 17.5 15.5 14.8" stroke="#e7e2d3" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'old_compass':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <circle cx="12" cy="12.5" r="7.2" fill="#b88e44" stroke="#2c1d0b" strokeWidth="1.6" />
          <circle cx="12" cy="12.5" r="5.1" fill="#e8dcc0" stroke="#5e431a" strokeWidth="1" />
          <path d="M12 8.2L13.8 12.5L12 16.8L10.2 12.5Z" fill="#c23b2b" stroke="#29120e" strokeWidth="0.9" />
          <circle cx="12" cy="4.2" r="1.3" stroke="#b88e44" strokeWidth="1.3" />
        </svg>
      );
    case 'ship_journal':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <rect x="5" y="4.5" width="13.5" height="15.5" rx="1.8" fill="#6b3e24" stroke="#231208" strokeWidth="1.5" />
          <path d="M8.5 4.8V19.6" stroke="#3c2110" strokeWidth="1.4" />
          <path d="M11 9H16M11 12H15.5M11 15H14.5" stroke="#e3cba0" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'old_map':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path
            d="M4.5 6.5L9.5 5L14.5 6.8L19.5 5.2V17.5L14.5 19.2L9.5 17.4L4.5 19V6.5Z"
            fill="#dfc899"
            stroke="#3a2814"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M9.5 5V17.4M14.5 6.8V19.2" stroke="#8a6c40" strokeWidth="1.1" />
          <path d="M11.5 10.5L13.5 12.5M13.5 10.5L11.5 12.5" stroke="#a63628" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    default: {
      // Fish icon (raw vs cooked color tone!)
      const isCooked = id.startsWith('cooked_');
      const fill = isCooked
        ? '#c77a34'
        : id === 'raw_mahi'
          ? '#4fb39b'
          : id === 'raw_trevally'
            ? '#6495b8'
            : id === 'raw_seabass'
              ? '#9bb0bd'
              : '#de6b54';
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path
            d="M19.5 12C17 8 12.5 7 8 9.2L4.5 7.5L5.8 12L4.5 16.5L8 14.8C12.5 17 17 16 19.5 12Z"
            fill={fill}
            stroke="#24160e"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle cx="15.6" cy="11.2" r="1.1" fill="#18120e" />
          {isCooked && (
            <path d="M10.5 9.8L12.5 14.2M13 9.5L14.5 13.8" stroke="#5c2d10" strokeWidth="1.3" strokeLinecap="round" />
          )}
        </svg>
      );
    }
  }
}

export function IslandLogoEmblem({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
      <circle cx="32" cy="32" r="29" fill="rgba(13, 28, 36, 0.72)" stroke="#e4c288" strokeWidth="2" />
      <circle cx="32" cy="24" r="9" fill="#f3b05a" />
      <path d="M13 38L26 23L35 33L42 26L52 38H13Z" fill="#2c5e3b" stroke="#0d1e16" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M10 40C17 37.5 24 42.5 32 40C40 37.5 47 42.5 54 40" stroke="#7dd3da" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M14 46C21 44 27 48 34 46C41 44 46 47.5 50 46" stroke="#4ba7b8" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
