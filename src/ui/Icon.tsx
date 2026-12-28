// Small line icons, drawn here so the page loads nothing from other sites.
const PATHS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  upload: 'M12 16V4m0 0L7 9m5-5l5 5M4 16v4h16v-4',
  report: 'M5 20V10m7 10V4m7 16v-7',
  review: 'M9 9a3 3 0 1 1 4 2.8c-.7.3-1 .8-1 1.7m0 3v.1M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  messages: 'M4 5h16v11H9l-5 4z',
  export: 'M12 4v12m0 0l-5-5m5 5l5-5M4 20h16',
  accuracy: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-5a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  key: 'M14 10a4 4 0 1 0-4 4 4 4 0 0 0 4-4zm-1 3l7 7m-3-3l2-2',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm-6 9c0-4 2.500-6 6-6s6 2 6 6m1-15.500a3.500 3.500 0 0 1 0 6M18 14.500c2 .8 3 2.600 3 5.500',
}
export type IconName = keyof typeof PATHS

export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
)
