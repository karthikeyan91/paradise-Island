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
    case 'raw_crab':
    case 'cooked_crab': {
      const isRoasted = id === 'cooked_crab';
      const shellFill = isRoasted ? '#e35122' : '#c65031';
      const legStroke = isRoasted ? '#9c2d12' : '#85301a';
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          {/* Pincers */}
          <path
            d="M7.5 11C5.2 9.5 4.8 7 6.8 5.8C7.6 5.4 8.5 6.3 8 7.5C7.6 8.2 8.8 8.8 9.2 9.8"
            stroke="#2a120a"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M7.5 11C5.2 9.5 4.8 7 6.8 5.8C7.6 5.4 8.5 6.3 8 7.5C7.6 8.2 8.8 8.8 9.2 9.8"
            stroke={shellFill}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M16.5 11C18.8 9.5 19.2 7 17.2 5.8C16.4 5.4 15.5 6.3 16 7.5C16.4 8.2 15.2 8.8 14.8 9.8"
            stroke="#2a120a"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M16.5 11C18.8 9.5 19.2 7 17.2 5.8C16.4 5.4 15.5 6.3 16 7.5C16.4 8.2 15.2 8.8 14.8 9.8"
            stroke={shellFill}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {/* 6 Legs */}
          <path
            d="M7 13.5L3.6 14.2M7.4 15.6L4.2 17.2M8.8 17.2L6.4 19.4M17 13.5L20.4 14.2M16.6 15.6L19.8 17.2M15.2 17.2L17.6 19.4"
            stroke={legStroke}
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          {/* Carapace */}
          <ellipse cx="12" cy="14" rx="5.6" ry="4.1" fill={shellFill} stroke="#2a120a" strokeWidth="1.5" />
          {/* Eyes */}
          <circle cx="9.9" cy="11.1" r="1.0" fill="#18120e" />
          <circle cx="14.1" cy="11.1" r="1.0" fill="#18120e" />
          {/* Roasted grill marks / warm sheen */}
          {isRoasted ? (
            <path d="M9.6 13.4L14.4 13.4M10.2 15.4L13.8 15.4" stroke="#611e09" strokeWidth="1.2" strokeLinecap="round" />
          ) : (
            <path d="M9.5 12.8C11 12.1 13 12.1 14.5 12.8" stroke="#e99173" strokeWidth="1.1" strokeLinecap="round" />
          )}
        </svg>
      );
    }
    case 'tomato':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <circle cx="12" cy="13.5" r="6.4" fill="#d93d2b" stroke="#36100a" strokeWidth="1.5" />
          <path d="M12 7.2V4.5M9.5 7.8L12 8.8L14.5 7.8M10.4 6.4L12 8.4L13.6 6.4" stroke="#3f8f3b" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M8.8 11.4C9.4 10.2 10.4 9.7 11.4 9.6" stroke="#f79a88" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'carrot':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M15.5 8.5L18.5 5.5M14.2 7.5L15.6 4.2M16.5 9.8L19.8 8.4" stroke="#45943c" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M14.8 8.2L5.5 18.8C5.1 19.3 5.7 19.9 6.2 19.5L16.5 10.4C17.4 9.5 15.8 7.3 14.8 8.2Z" fill="#eb7d26" stroke="#381b07" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M10.5 13L12.1 14.4M8.5 15.2L9.8 16.3" stroke="#b54f12" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
      );
    case 'sweet_corn':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <ellipse cx="12" cy="11.5" rx="3.8" ry="6.6" transform="rotate(20 12 11.5)" fill="#ebb834" stroke="#3d2906" strokeWidth="1.4" />
          <path d="M7.5 13.5C7 17 8.5 19.5 11.5 19.8C10 17.5 9.5 15.5 9.5 13.5" fill="#4f943c" stroke="#1c3815" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M15.5 14.2C14.8 17.5 13 19.5 10.5 19.8C12 17.8 13.2 16 14 14" fill="#3f7d30" stroke="#1c3815" strokeWidth="1.3" strokeLinejoin="round" />
        </svg>
      );
    case 'pineapple':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M12 8L9 4M12 8L12 3.5M12 8L15 4M11 8.5L7.5 6.2M13 8.5L16.5 6.2" stroke="#45943c" strokeWidth="1.7" strokeLinecap="round" />
          <ellipse cx="12" cy="14.2" rx="5.1" ry="6" fill="#e6a828" stroke="#3b2607" strokeWidth="1.5" />
          <path d="M8.5 12L15.5 16.4M8.5 16.4L15.5 12" stroke="#a66912" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
      );
    case 'mango':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M14.5 6.5C17.8 7.5 18.8 12 16.5 15.8C14.2 19.4 9.5 19.8 7.4 17.6C5.6 15.8 6.4 12.2 8.8 9.2C10.5 7 12.6 6 14.5 6.5Z" fill="#f28b30" stroke="#3b1b06" strokeWidth="1.5" />
          <path d="M14.2 6.4L15.4 4.2M14.8 5.2L17.6 5.6" stroke="#3f8c39" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M10.4 10.4C11.6 9 13 8.4 14.2 8.6" stroke="#ffd27d" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'fresh_egg':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M12 4.5C15.5 4.5 17.8 10.2 17.8 14.2C17.8 17.8 15.2 19.8 12 19.8C8.8 19.8 6.2 17.8 6.2 14.2C6.2 10.2 8.5 4.5 12 4.5Z" fill="#e5c8a2" stroke="#3b2816" strokeWidth="1.5" />
          <circle cx="10.2" cy="11.5" r="0.8" fill="#a88156" />
          <circle cx="14.2" cy="14.8" r="0.9" fill="#a88156" />
          <circle cx="11.6" cy="16.4" r="0.7" fill="#a88156" />
        </svg>
      );
    case 'goat_milk':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M9.5 5H14.5V7.5L16.5 10.2V18.5C16.5 19.3 15.8 20 15 20H9C8.2 20 7.5 19.3 7.5 18.5V10.2L9.5 7.5V5Z" fill="#f5f1e6" stroke="#2c2a26" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M8.5 13H15.5V16.8H8.5V13Z" fill="#7ec9d1" opacity="0.55" />
          <path d="M9 5H15" stroke="#a67549" strokeWidth="2.2" strokeLinecap="round" />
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
