import {clockMode, clockModes, clockTick, dayTicks, growthTicksPerSecond, serverWallTick} from '../world/world-time.mjs';
import {RequestError} from './errors.mjs';
import {isWeather} from '../world/weather.mjs';

const weatherDurations={
  clear:[12_000,180_000],
  cloudy:[2_400,6_000],
  rain:[12_000,24_000],
  snow:[12_000,24_000],
};

export function createWorldTime(store, now = Date.now, random = Math.random, {growthScale=1}={}) {
  const saved=store.getState('world-time','','clock')?.value;
  const savedWeather=store.getState('world-time','','weather')?.value;
  let state={tick:saved?.tick ?? 6000,mode:clockMode(saved),at:now()};
  let growthAt=state.at, totalGrowthTicks=0;
  const speed=mode=>growthTicksPerSecond(mode)*growthScale;
  function growthTicks(at=now()) {
    if (at>growthAt) {
      totalGrowthTicks+=(at-growthAt)*speed(state.mode)/1000;
      growthAt=at;
    }
    return totalGrowthTicks;
  }
  function tickAt(at) {
    return state.mode==='real' ? serverWallTick(at) : clockTick(state,at-state.at);
  }
  function snapshot(at=now()) {
    return {tick:tickAt(at),frozen:state.mode==='frozen',...(state.mode==='real' && {mode:'real'})};
  }

  const initialWeather=isWeather(savedWeather?.mode)?savedWeather.mode:'clear';
  function phaseDuration(mode) {
    const [min,max]=weatherDurations[mode];
    return Math.min(max,min+Math.floor(random()*(max-min+1)));
  }
  const savedBudget=savedWeather?.remainingTicks;
  const oldDeadline=savedWeather?.nextChangeAt;
  const remainingTicks=Number.isFinite(savedBudget) && savedBudget>=0 ? savedBudget :
    Number.isSafeInteger(oldDeadline) && oldDeadline>0 ?
      Math.max(0,oldDeadline-state.at)*speed(state.mode==='frozen'?'fast':state.mode)/1000 : phaseDuration(initialWeather);
  const dynamic=savedWeather?.dynamic===true;
  let conditions={mode:initialWeather,dynamic,deadline:dynamic?remainingTicks:null};
  function weatherSettings() {
    const at=now();
    const growth=growthTicks(at);
    const rate=speed(state.mode);
    const {mode,dynamic,deadline}=conditions;
    return {mode,dynamic,nextChangeAt:dynamic && rate>0 ?
      Math.ceil(at+Math.max(0,deadline-growth)*1000/rate) : null};
  }
  function persistWeather(next,growth) {
    store.putState('world-time','','weather',3,{mode:next.mode,dynamic:next.dynamic,
      remainingTicks:next.dynamic ? Math.max(0,next.deadline-growth) : null});
  }
  function applyWeather(mode,dynamic,deadline,growth) {
    if (conditions.mode===mode && conditions.dynamic===dynamic && conditions.deadline===deadline) return;
    const next={mode,dynamic,deadline};
    persistWeather(next,growth);
    conditions=next;
  }
  return {
    snapshot,
    growthTicks:()=>growthTicks(),
    checkpoint() {
      const at=now();
      const growth=growthTicks(at);
      store.atomic(()=>{
        store.putState('world-time','','clock',2,{...snapshot(at),mode:state.mode});
        if (conditions.dynamic) persistWeather(conditions,growth);
      });
    },
    weather:()=>conditions.mode,
    weatherSettings,
    setWeather({mode,dynamic}={}) {
      if (mode===undefined && dynamic===undefined || mode!==undefined && !isWeather(mode) ||
          dynamic!==undefined && typeof dynamic!=='boolean') {
        throw new RequestError(400,'invalid_weather');
      }
      const nextMode=mode??conditions.mode;
      const nextDynamic=dynamic??conditions.dynamic;
      const growth=growthTicks();
      const when=nextDynamic ? conditions.dynamic && mode===undefined ? conditions.deadline :
        growth+phaseDuration(nextMode) : null;
      applyWeather(nextMode,nextDynamic,when,growth);
      return weatherSettings();
    },
    advanceWeather() {
      const growth=growthTicks();
      if (!conditions.dynamic || state.mode==='frozen' || growth<conditions.deadline) return;
      const nextMode=conditions.mode==='clear' || conditions.mode==='cloudy' ? 'rain' : 'clear';
      applyWeather(nextMode,true,growth+phaseDuration(nextMode),growth);
      return weatherSettings();
    },
    set({tick,frozen,mode}={}) {
      if (tick===undefined && frozen===undefined && mode===undefined ||
          tick!==undefined && (!Number.isSafeInteger(tick) || tick<0 || tick>=dayTicks) ||
          frozen!==undefined && typeof frozen!=='boolean' ||
          mode!==undefined && (!clockModes.includes(mode) || mode==='real' && tick!==undefined ||
            frozen!==undefined && frozen!==(mode==='frozen'))) {
        throw new RequestError(400,'invalid_world_time');
      }
      const at=now();
      const growth=growthTicks(at);
      const nextMode=mode ?? (frozen!==undefined ? frozen?'frozen':'fast' :
        state.mode==='real' && tick!==undefined ? 'fast' : state.mode);
      const next={tick:tick??tickAt(at),mode:nextMode,frozen:nextMode==='frozen'};
      store.atomic(()=>{
        store.putState('world-time','','clock',2,next);
        if (conditions.dynamic) persistWeather(conditions,growth);
      });
      state={...next,at};
      return snapshot(at);
    },
  };
}
