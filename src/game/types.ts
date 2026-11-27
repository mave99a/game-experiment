export type TimePreset = 'noon' | 'afternoon' | 'sunset';

export type SecretId =
  | 'beach-ball'
  | 'lighthouse-bell'
  | 'windmill-breeze'
  | 'conch-shell'
  | 'paper-boat';

export interface SecretMeta {
  id: SecretId;
  title: string;
  location: string;
  hint: string;
  memoryNote: string;
}

export const SECRETS_CATALOG: SecretMeta[] = [
  {
    id: 'beach-ball',
    title: 'Driftwood Goal',
    location: 'South Cove Beach',
    hint: 'A striped beach ball rests on the warm sand near two driftwood posts.',
    memoryNote: 'A sunny volley across the cove—just like endless August afternoons.',
  },
  {
    id: 'lighthouse-bell',
    title: 'Harbor Bell',
    location: 'Lighthouse Bluff',
    hint: 'Climb the winding cliff path to the red-and-white lighthouse overlook.',
    memoryNote: 'The bronze chime carries over the tide, waking a wheel of seagulls.',
  },
  {
    id: 'windmill-breeze',
    title: 'Windmill Sails',
    location: 'East Windmill Hill',
    hint: 'An old stone windmill waits on the eastern hill for someone to free its brake.',
    memoryNote: 'Wooden sails catch the salt wind, lifting golden dandelion fluff skyward.',
  },
  {
    id: 'conch-shell',
    title: 'Singing Conch',
    location: 'Tidepool Arch',
    hint: 'Down by the eastern stone arch, something pearlescent glints beside the water.',
    memoryNote: 'Hold it close and the whole horizon hums in a warm major chord.',
  },
  {
    id: 'paper-boat',
    title: 'Paper Voyage',
    location: 'Timber Pier',
    hint: 'Walk to the very end of the wooden harbor pier looking out to sea.',
    memoryNote: 'A folded paper skiff catches the outgoing current toward distant islands.',
  },
];

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
  label?: string;
}

export interface NearbyPrompt {
  id: SecretId;
  actionLabel: string;
  discovered: boolean;
}

export interface GameHudState {
  started: boolean;
  discoveredSecrets: SecretId[];
  activeToast: SecretMeta | null;
  nearbyPrompt: NearbyPrompt | null;
  timePreset: TimePreset;
  muted: boolean;
  isSwimming: boolean;
  cameraMode: 'follow' | 'scenic';
  webglError: string | null;
}
