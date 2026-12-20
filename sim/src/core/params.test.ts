import { describe, expect, it } from 'vitest';
import { MISSION_IDS } from '../missions/mission';
import { DEFAULT_PARAMS, parseParams } from './params';

describe('parseParams', () => {
  it('returns the defaults for an empty address', () => {
    const { params, warnings } = parseParams('');

    expect(params).toEqual(DEFAULT_PARAMS);
    expect(warnings).toEqual([]);
  });

  it('reads the example from the plan', () => {
    const { params, warnings } = parseParams('?env=city&time=21.5&seed=7&quality=low');

    expect(params.env).toBe('city');
    expect(params.timeOfDay).toBe(21.5);
    expect(params.seed).toBe(7);
    expect(params.quality).toBe('low');
    expect(warnings).toEqual([]);
  });

  it('reads the debug settings', () => {
    const { params } = parseParams('?debug=1&paused=true&speed=0.5');

    expect(params.debug).toBe(true);
    expect(params.paused).toBe(true);
    expect(params.speed).toBe(0.5);
  });

  it('treats a bare flag as switched on and 0 as switched off', () => {
    expect(parseParams('?debug').params.debug).toBe(true);
    expect(parseParams('?paused').params.paused).toBe(true);
    expect(parseParams('?debug=0').params.debug).toBe(false);
    expect(parseParams('?paused=off').params.paused).toBe(false);
  });

  it('ignores upper and lower case in names of environments and presets', () => {
    const { params } = parseParams('?env=Mountains&quality=ULTRA');

    expect(params.env).toBe('mountains');
    expect(params.quality).toBe('ultra');
  });

  it('falls back to the default and warns when a value is not understood', () => {
    const { params, warnings } = parseParams(
      '?env=moon&time=25&seed=1.5&quality=best&debug=maybe&speed=fast',
    );

    expect(params).toEqual(DEFAULT_PARAMS);
    expect(warnings).toHaveLength(6);
    expect(warnings[0]).toContain('env="moon"');
  });

  it('rejects values outside their range', () => {
    expect(parseParams('?time=-1').params.timeOfDay).toBeNull();
    expect(parseParams('?seed=-3').params.seed).toBe(DEFAULT_PARAMS.seed);
    expect(parseParams('?speed=0').params.speed).toBe(1);
    expect(parseParams('?speed=100').params.speed).toBe(1);
    expect(parseParams('?time=').params.timeOfDay).toBeNull();
  });

  it('accepts the ends of each range', () => {
    expect(parseParams('?time=0').params.timeOfDay).toBe(0);
    expect(parseParams('?time=24').params.timeOfDay).toBe(24);
    expect(parseParams('?seed=0').params.seed).toBe(0);
    expect(parseParams('?speed=8').params.speed).toBe(8);
  });

  it('reads the control settings', () => {
    const { params, warnings } = parseParams('?stickmode=3&expo=0.6&sticks=0');

    expect(params.stickMode).toBe(3);
    expect(params.expo).toBe(0.6);
    expect(params.sticks).toBe(false);
    expect(warnings).toEqual([]);
  });

  it('uses stick mode 2 with the stick monitor shown unless told otherwise', () => {
    const { params } = parseParams('');

    expect(params.stickMode).toBe(2);
    expect(params.sticks).toBe(true);
    expect(params.expo).toBeGreaterThanOrEqual(0);
    expect(params.expo).toBeLessThanOrEqual(1);
  });

  it('rejects stick modes and expo values that do not exist', () => {
    for (const query of ['?stickmode=4', '?stickmode=0', '?stickmode=two', '?stickmode=2.0']) {
      const { params, warnings } = parseParams(query);
      expect(params.stickMode, query).toBe(2);
      expect(warnings, query).toHaveLength(1);
    }
    expect(parseParams('?expo=1.5').params.expo).toBe(DEFAULT_PARAMS.expo);
    expect(parseParams('?expo=-0.1').params.expo).toBe(DEFAULT_PARAMS.expo);
  });

  it('reads the camera view, and falls back to the chase camera', () => {
    expect(parseParams('').params.camera).toBe('chase');
    expect(parseParams('?camera=fpv').params.camera).toBe('fpv');
    expect(parseParams('?camera=FREE').params.camera).toBe('free');

    const { params, warnings } = parseParams('?camera=helicopter');
    expect(params.camera).toBe('chase');
    expect(warnings).toHaveLength(1);
  });

  it('reads the upward gimbal setting, which is off unless asked for', () => {
    expect(parseParams('').params.gimbalUpward).toBe(false);
    expect(parseParams('?gimbalup=1').params.gimbalUpward).toBe(true);
    expect(parseParams('?gimbalup').params.gimbalUpward).toBe(true);
    expect(parseParams('?gimbalup=0').params.gimbalUpward).toBe(false);
  });

  it('reads the camera settings: zoom, exposure compensation, grid lines, clean view', () => {
    const none = parseParams('').params;
    expect(none).toMatchObject({ zoom: 1, ev: 0, grid: 'off', clean: false });

    const { params, warnings } = parseParams('?zoom=4&ev=-1.3&grid=thirds&clean=1');
    expect(warnings).toEqual([]);
    expect(params).toMatchObject({ zoom: 4, ev: -1.3, grid: 'thirds', clean: true });
    expect(parseParams('?grid=diagonals').params.grid).toBe('diagonals');
  });

  it('keeps the camera settings within what the camera can do', () => {
    const { params, warnings } = parseParams('?zoom=12&ev=5&grid=hexagons');
    expect(params).toMatchObject({ zoom: 1, ev: 0, grid: 'off' });
    expect(warnings).toHaveLength(3);
    expect(parseParams('?zoom=8&ev=3').warnings).toEqual([]);
    expect(parseParams('?zoom=0.5').warnings).toHaveLength(1);
  });

  it('reads the battery and return-to-home settings', () => {
    const { params } = parseParams('');
    expect(params.drain).toBe(1);
    expect(params.battery).toBe(100);
    expect(params.returnAltitude).toBe(100);

    const asked = parseParams('?drain=20&battery=35&rthalt=60');
    expect(asked.warnings).toEqual([]);
    expect(asked.params.drain).toBe(20);
    expect(asked.params.battery).toBe(35);
    expect(asked.params.returnAltitude).toBe(60);
    // A battery that never runs down.
    expect(parseParams('?drain=0').params.drain).toBe(0);
  });

  it('keeps battery and return-to-home settings within what makes sense', () => {
    const { params, warnings } = parseParams('?drain=500&battery=120&rthalt=5');
    expect(params.drain).toBe(1);
    expect(params.battery).toBe(100);
    expect(params.returnAltitude).toBe(100);
    expect(warnings).toHaveLength(3);
  });

  it('reads what the aircraft does about obstacles', () => {
    expect(parseParams('').params.avoidance).toBeNull();
    for (const mode of ['off', 'brake', 'bypass'] as const) {
      expect(parseParams(`?avoid=${mode}`).params.avoidance).toBe(mode);
    }
    const { params, warnings } = parseParams('?avoid=dodge');
    expect(params.avoidance).toBeNull();
    expect(warnings).toHaveLength(1);
  });

  it('ignores settings it does not know', () => {
    const { params, warnings } = parseParams('?utm_source=x&foo=bar');

    expect(params).toEqual(DEFAULT_PARAMS);
    expect(warnings).toEqual([]);
  });

  it('reads whether the sound starts on, and how loud it is', () => {
    expect(parseParams('').params.sound).toBe(true);
    expect(parseParams('').params.volume).toBe(0.7);
    expect(parseParams('?sound=0').params.sound).toBe(false);
    expect(parseParams('?sound=off&volume=0.25').params).toMatchObject({
      sound: false,
      volume: 0.25,
    });
    expect(parseParams('?volume=0').params.volume).toBe(0);

    const { params, warnings } = parseParams('?volume=11&sound=loud');
    expect(params.volume).toBe(0.7);
    expect(params.sound).toBe(true);
    expect(warnings).toHaveLength(2);
  });

  it('reads whether messages are spoken, and how loud the surroundings are', () => {
    expect(parseParams('').params.voice).toBe(true);
    expect(parseParams('').params.ambience).toBe(1);
    expect(parseParams('?voice=0&ambience=0.4').params).toMatchObject({
      voice: false,
      ambience: 0.4,
    });
    expect(parseParams('?ambience=0').params.ambience).toBe(0);

    const { params, warnings } = parseParams('?ambience=3&voice=loud');
    expect(params.ambience).toBe(1);
    expect(params.voice).toBe(true);
    expect(warnings).toHaveLength(2);
  });

  it('reads the date, the latitude and how fast the time of day passes', () => {
    const { params, warnings } = parseParams('?time=6.5&date=12-21&lat=-33.9&timespeed=600');

    expect(params.timeOfDay).toBe(6.5);
    expect(params.dayOfYear).toBe(355);
    expect(params.latitude).toBe(-33.9);
    expect(params.timeSpeed).toBe(600);
    expect(warnings).toEqual([]);
    expect(parseParams('?date=1-1').params.dayOfYear).toBe(1);
    expect(parseParams('?date=06-21').params.dayOfYear).toBe(172);
  });

  it('leaves date, latitude and time speed alone when they make no sense', () => {
    for (const address of ['?date=13-1', '?date=2-30', '?date=june', '?date=6', '?date=0-10']) {
      const { params, warnings } = parseParams(address);
      expect(params.dayOfYear).toBeNull();
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain('date');
    }
    expect(parseParams('?lat=80').params.latitude).toBeNull();
    expect(parseParams('?lat=80').warnings).toHaveLength(1);
    expect(parseParams('?timespeed=-1').params.timeSpeed).toBe(0);
    expect(parseParams('?timespeed=fast').warnings).toHaveLength(1);
  });

  it('has automatic exposure on unless the address switches it off', () => {
    expect(parseParams('').params.autoExposure).toBe(true);
    expect(parseParams('?autoexposure=0').params.autoExposure).toBe(false);
    expect(parseParams('?autoexposure=1').params.autoExposure).toBe(true);
    expect(parseParams('?autoexposure=maybe').warnings).toHaveLength(1);
  });

  it('reads the weather, and has none asked for unless the address names one', () => {
    expect(parseParams('').params.weather).toBeNull();
    for (const weather of ['clear', 'hazy', 'overcast', 'windy', 'fog'] as const) {
      const { params, warnings } = parseParams(`?weather=${weather}`);
      expect(params.weather).toBe(weather);
      expect(warnings).toEqual([]);
    }
    const storm = parseParams('?weather=storm');
    expect(storm.params.weather).toBeNull();
    expect(storm.warnings).toHaveLength(1);
  });

  it('reads a wind asked for by hand: speed, where it comes from and how gusty it is', () => {
    const none = parseParams('').params;
    expect([none.windSpeed, none.windFromDeg, none.windGusts]).toEqual([null, null, null]);

    const { params, warnings } = parseParams('?wind=12.5&winddir=90&gusts=0.4');
    expect(params.windSpeed).toBe(12.5);
    expect(params.windFromDeg).toBe(90);
    expect(params.windGusts).toBe(0.4);
    expect(warnings).toEqual([]);

    expect(parseParams('?wind=0').params.windSpeed).toBe(0);
    expect(parseParams('?wind=40').params.windSpeed).toBe(40);
    expect(parseParams('?gusts=1').params.windGusts).toBe(1);
  });

  it('leaves the wind alone when what was asked for makes no sense', () => {
    for (const address of ['?wind=-3', '?wind=90', '?wind=strong', '?winddir=400', '?gusts=2']) {
      const { params, warnings } = parseParams(address);
      expect([params.windSpeed, params.windFromDeg, params.windGusts]).toEqual([null, null, null]);
      expect(warnings).toHaveLength(1);
    }
  });
});

describe('dynamic resolution in the address', () => {
  it('is left to the settings unless it is asked for', () => {
    expect(parseParams('').params.dynamicResolution).toBeNull();
    expect(parseParams('?dynres=1').params.dynamicResolution).toBe(true);
    expect(parseParams('?dynres=0').params.dynamicResolution).toBe(false);
    expect(parseParams('?dynres=off').params.dynamicResolution).toBe(false);
  });

  it('warns about a value it does not understand', () => {
    const { params, warnings } = parseParams('?dynres=sometimes');

    expect(params.dynamicResolution).toBe(true);
    expect(warnings[0]).toContain('dynres');
  });
});

describe('limits and signal in the address', () => {
  it('reads the height limit, the distance limit and the range of the signal', () => {
    const none = parseParams('').params;
    expect(none.maxHeight).toBeNull();
    expect(none.maxDistance).toBeNull();
    expect(none.signalRange).toBeNull();
    expect(none.failsafe).toBe('return');

    const { params, warnings } = parseParams('?maxheight=250&maxdist=800&range=1500');
    expect(params.maxHeight).toBe(250);
    expect(params.maxDistance).toBe(800);
    expect(params.signalRange).toBe(1500);
    expect(warnings).toEqual([]);
  });

  it('can switch the signal off: it then never fades', () => {
    const { params, warnings } = parseParams('?range=off');
    expect(params.signalRange).toBe(Infinity);
    expect(warnings).toEqual([]);
  });

  it('refuses limits the aircraft does not offer', () => {
    const { params, warnings } = parseParams('?maxheight=900&maxdist=3&range=5');
    expect(params.maxHeight).toBeNull();
    expect(params.maxDistance).toBeNull();
    expect(params.signalRange).toBeNull();
    expect(warnings).toHaveLength(3);
  });

  it('reads what the aircraft does when the signal is lost', () => {
    for (const action of ['return', 'hover', 'land'] as const) {
      expect(parseParams(`?signallost=${action}`).params.failsafe).toBe(action);
    }
    const { params, warnings } = parseParams('?signallost=panic');
    expect(params.failsafe).toBe('return');
    expect(warnings).toHaveLength(1);
  });
});

describe('a mission in the address', () => {
  it('starts none without being asked', () => {
    expect(parseParams('').params.mission).toBeNull();
  });

  it('reads the name of each mission, in any letters', () => {
    for (const id of MISSION_IDS) {
      const { params, warnings } = parseParams(`?mission=${id}`);
      expect(params.mission).toBe(id);
      expect(warnings).toEqual([]);
    }
    expect(parseParams('?mission=Gates').params.mission).toBe('gates');
  });

  it('refuses a mission there is not, and says so', () => {
    const { params, warnings } = parseParams('?mission=moon');
    expect(params.mission).toBeNull();
    expect(warnings).toHaveLength(1);
  });
});

describe('the map in the address', () => {
  it("is the pilot's own choice when nothing is asked for", () => {
    expect(parseParams('').params.map).toBeNull();
  });

  it('reads how the map is to be shown', () => {
    expect(parseParams('?map=large').params.map).toBe('large');
    expect(parseParams('?map=OFF').params.map).toBe('off');
    expect(parseParams('?map=small').params.map).toBe('small');
  });

  it('refuses what the map cannot be, and says so', () => {
    const { params, warnings } = parseParams('?map=round');
    expect(params.map).toBeNull();
    expect(warnings).toHaveLength(1);
  });
});

describe('the tutorial in the address', () => {
  it('is left to the browser when nothing is asked for', () => {
    expect(parseParams('').params.tutorial).toBeNull();
  });

  it('is asked for or kept away', () => {
    expect(parseParams('?tutorial=1').params.tutorial).toBe(true);
    expect(parseParams('?tutorial=0').params.tutorial).toBe(false);
  });
});

describe('the key hints in the address', () => {
  it('are off unless asked for', () => {
    expect(parseParams('').params.hints).toBe(false);
    expect(parseParams('?hints=1').params.hints).toBe(true);
  });
});

describe('the welcome screen in the address', () => {
  it('is there unless the address says otherwise', () => {
    expect(parseParams('').params.welcome).toBe(true);
    expect(parseParams('?welcome=0').params.welcome).toBe(false);
    expect(parseParams('?welcome=1').params.welcome).toBe(true);
  });
});
