/**
 * A line for the loading screen: something worth knowing while a place is built. They go
 * round in their order, one for every time a place is loaded, so nothing here depends on
 * chance or on the clock.
 */
export const LOADING_TIPS: readonly string[] = [
  'T takes off and lands. H brings the aircraft home.',
  'Esc opens the settings: controls, sound, flight and the app. Each line names its key.',
  'E lists the places to fly. L sets the time of day and the weather.',
  '1, 2 and 3 are Cine, Normal and Sport mode. In Sport the obstacle sensors are off.',
  'V changes the view: behind the aircraft, its own camera, or a free camera.',
  'Tab makes the map large. The yellow H is where you took off.',
  '/ lists your flights. Any of them can be played back or saved.',
  '0 lists the training missions, from a first hover to a night landing in the city.',
  'B takes a photo and C records a video of what is on the screen.',
  'Water ends a flight. Fly as low over it as you dare.',
  'A return to home climbs first, then flies straight back. Space gives you the sticks again.',
  'Behind a hill or a tower the signal gets weak. Without it the aircraft comes home.',
];

/** The tip for the nth loading screen, counted from 0. */
export function loadingTip(count: number): string {
  const tips = LOADING_TIPS;
  return tips[((Math.floor(count) % tips.length) + tips.length) % tips.length] ?? '';
}
