import type { BuildingType, ResourceType, UnitType, UpgradeType } from '../game/types';

type IconKind = UnitType | BuildingType | ResourceType | UpgradeType | 'era';

interface UnitIconProps {
  kind: IconKind;
  className?: string;
}

export function UnitIcon({ kind, className = 'w-6 h-6' }: UnitIconProps) {
  switch (kind) {
    // Resources
    case 'steel':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <polygon points="12 3 20 8 20 16 12 21 4 16 4 8" fill="currentColor" fillOpacity="0.18" />
          <path d="M12 3v9m0 0 8-4m-8 4L4 8m8 4v9" />
        </svg>
      );
    case 'oil':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M12 3C8.5 8 6 11.2 6 14.5a6 6 0 0 0 12 0C18 11.2 15.5 8 12 3Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" strokeLinecap="round" />
        </svg>
      );
    case 'supplies':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <rect x="4" y="6" width="16" height="13" rx="1.5" fill="currentColor" fillOpacity="0.18" />
          <path d="M4 10.5h16M9 6v13M15 6v13" />
        </svg>
      );

    // Units
    case 'engineer':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 11a6 6 0 0 1 12 0H6Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M4 11h16M12 5V3M8 15l-2 6h12l-2-6H8Z" />
          <path d="M10 18h4" />
        </svg>
      );
    case 'rifleman':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9.5" cy="7" r="2.8" fill="currentColor" fillOpacity="0.22" />
          <path d="M5.5 20v-5.5a3 3 0 0 1 3-3h2a3 3 0 0 1 3 3V20" />
          <path d="M12 13h9M18 11.2v1.8M15 13v2.5" />
        </svg>
      );
    case 'rocket':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 11h13l3 1.5-3 1.5H4v-3Z" fill="currentColor" fillOpacity="0.22" />
          <circle cx="10" cy="7" r="2.4" />
          <path d="M6.5 20v-4.5h7V20M3 10v5" />
        </svg>
      );
    case 'sniper':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="7" cy="8" r="2.4" fill="currentColor" fillOpacity="0.2" />
          <path d="M3 19l2.5-6h4L11 19" />
          <path d="M9 13h12.5M14 10.6h4.5M16.2 10.6V13M18.5 13l1.2 3.5" />
        </svg>
      );
    case 'medic':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="6.5" r="2.8" fill="currentColor" fillOpacity="0.2" />
          <path d="M6.5 20v-5.5a3.5 3.5 0 0 1 3.5-3.5h4a3.5 3.5 0 0 1 3.5 3.5V20" />
          <path d="M12 13.5v4M10 15.5h4" strokeWidth="2.1" />
        </svg>
      );
    case 'buggy':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 15v-3l3-3h7l3 3h5v3H3Z" fill="currentColor" fillOpacity="0.2" />
          <path d="M10 9V6h6" />
          <circle cx="7" cy="17" r="2.3" />
          <circle cx="17" cy="17" r="2.3" />
        </svg>
      );
    case 'ambulance':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 15V8h11v7H3Z" fill="currentColor" fillOpacity="0.2" />
          <path d="M14 10h4l3 3v2h-7v-5Z" />
          <path d="M8.5 9.8v3.4M6.8 11.5h3.4" strokeWidth="2" />
          <path d="M14.5 7.5h2" />
          <circle cx="7" cy="17" r="2.2" />
          <circle cx="17.5" cy="17" r="2.2" />
        </svg>
      );
    case 'ifv':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 15v-3.5l2.5-2h11l4.5 2.5V15H2.5Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M8.5 9.5L10 6.5h4.5l1 3M15.2 8h5.8" />
          <circle cx="5.5" cy="17" r="1.7" />
          <circle cx="10" cy="17" r="1.7" />
          <circle cx="14.5" cy="17" r="1.7" />
          <circle cx="19" cy="17" r="1.7" />
        </svg>
      );
    case 'tank':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="14" width="18" height="4.5" rx="2.2" fill="currentColor" fillOpacity="0.22" />
          <path d="M6 14l2-4h6l2 4" />
          <path d="M14 11h7.5" strokeWidth="2.1" />
          <circle cx="6.5" cy="16.25" r="0.8" fill="currentColor" />
          <circle cx="10.2" cy="16.25" r="0.8" fill="currentColor" />
          <circle cx="13.8" cy="16.25" r="0.8" fill="currentColor" />
          <circle cx="17.5" cy="16.25" r="0.8" fill="currentColor" />
        </svg>
      );
    case 'artillery':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 15h12v-4h5l1 2v4H3v-2Z" fill="currentColor" fillOpacity="0.2" />
          <path d="M4 13L11 6l3 3-7 6" />
          <circle cx="6.5" cy="18" r="1.8" />
          <circle cx="12" cy="18" r="1.8" />
          <circle cx="17.5" cy="18" r="1.8" />
        </svg>
      );
    case 'heavy_tank':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2.2" y="14" width="19.6" height="5" rx="2.4" fill="currentColor" fillOpacity="0.25" />
          <path d="M5 14l1.8-5h7.6l1.8 5" fill="currentColor" fillOpacity="0.16" />
          <path d="M14.5 10h7.5M14.5 12.2h7.5" strokeWidth="1.9" />
          <path d="M8.5 9V7.2h3.5V9" />
        </svg>
      );
    case 'helicopter':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 7h18M12 7v3" />
          <path d="M9 10h6.5a3.5 3.5 0 0 1 3.5 3.5v.5H9l-5-1.5v-1.2L9 12.5V10Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M3 10.5v3.5M10 14v3M16 14v3M8.5 17h9" />
        </svg>
      );

    // Buildings
    case 'hq':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 20V11l4-2h10l4 2v9H3Z" fill="currentColor" fillOpacity="0.2" />
          <path d="M7 9V6h10v3M12 6V2.5M12 2.5l4 1.2-4 1.2M10 20v-4h4v4" />
        </svg>
      );
    case 'housing':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <rect x="4" y="10" width="16" height="10" fill="currentColor" fillOpacity="0.18" />
          <rect x="7" y="5" width="10" height="5" />
          <path d="M8 14h2.5v2.5H8ZM13.5 14H16v2.5h-2.5Z" />
        </svg>
      );
    case 'power':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 20l2-13h4l2 13M13 20l1.6-10h3.4L20 20M3 20h18" fill="currentColor" fillOpacity="0.18" />
          <path d="M9 11l-1.2 2.5h2L8.6 16" />
        </svg>
      );
    case 'farm':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 19v-7a4 4 0 0 1 8 0v7M12 19v-7a4 4 0 0 1 8 0v7M3 19h18" fill="currentColor" fillOpacity="0.18" />
          <path d="M8 15v4M16 15v4" />
        </svg>
      );
    case 'silo':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 20V8a3.5 3.5 0 0 1 7 0v12M12 20V10a3.5 3.5 0 0 1 7 0v10M3 20h18" fill="currentColor" fillOpacity="0.2" />
          <path d="M5 13h7M12 15h7" />
        </svg>
      );
    case 'hospital':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="5" width="16" height="15" rx="1" fill="currentColor" fillOpacity="0.2" />
          <path d="M12 8.2v5.6M9.2 11h5.6" strokeWidth="2.3" />
          <path d="M9.5 20v-3.5h5V20" />
        </svg>
      );
    case 'barracks':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 19V10l9-4 9 4v9H3Z" fill="currentColor" fillOpacity="0.2" />
          <path d="M7.5 19v-5h3.5v5M13 19v-5h3.5v5" />
        </svg>
      );
    case 'factory':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M3 20V8l5 3V8l5 3V8h8v12H3Z" fill="currentColor" fillOpacity="0.2" />
          <rect x="8" y="14" width="8" height="6" />
        </svg>
      );
    case 'turret':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 20l2-6h8l2 6H6Z" fill="currentColor" fillOpacity="0.2" />
          <rect x="8" y="8" width="8" height="6" rx="1" />
          <path d="M16 9.8h5M16 12.2h5" />
        </svg>
      );
    case 'bunker':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 19l2-7h14l2 7H3Z" fill="currentColor" fillOpacity="0.24" />
          <path d="M6 12l2-3.5h8L18 12" />
          <path d="M7 15h10M11 8.5V6h2v2.5" />
        </svg>
      );
    case 'refinery':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="11" width="6" height="9" rx="1" fill="currentColor" fillOpacity="0.2" />
          <path d="M13 20V6h4v14M10 14h3M19 20V9M19 6.5c.8 1 .8 2 0 2.5-.8-.5-.8-1.5 0-2.5Z" />
        </svg>
      );
    case 'lab':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 20v-6h16v6H4Z" fill="currentColor" fillOpacity="0.18" />
          <path d="M7 14a5 5 0 0 1 10 0" />
          <path d="M12 9V5M10 5h4" />
        </svg>
      );
    case 'radar':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 20l4-6h4l4 6H6Z" fill="currentColor" fillOpacity="0.2" />
          <path d="M8 12a6 6 0 0 1 8.5-5.5L8 12Z" />
          <path d="M13 8l3-3M16.5 8.5a4 4 0 0 1 1 3" />
        </svg>
      );
    case 'airfield':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="16" rx="2" fill="currentColor" fillOpacity="0.14" />
          <circle cx="12" cy="12" r="5.5" />
          <path d="M10 9.5v5M14 9.5v5M10 12h4" />
        </svg>
      );
    case 'missile_tower':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 20l2-8h6l2 8H7Z" fill="currentColor" fillOpacity="0.2" />
          <rect x="6" y="5" width="12" height="7" rx="1" />
          <circle cx="9.5" cy="8.5" r="1.2" fill="currentColor" />
          <circle cx="14.5" cy="8.5" r="1.2" fill="currentColor" />
        </svg>
      );

    // Upgrades & Era
    case 'weapons':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="7" />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
          <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
        </svg>
      );
    case 'armor':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z" fill="currentColor" fillOpacity="0.2" />
          <path d="M12 7v10" />
        </svg>
      );
    case 'economy':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 17l5-5 4 3 7-8" />
          <path d="M15 7h5v5" />
        </svg>
      );
    case 'era':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3l8 6-8 12L4 9l8-6Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M4 9h16M12 3v18" />
        </svg>
      );
  }
}
