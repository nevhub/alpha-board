'use strict';

function gauge(current, max) {
  return { current, max };
}

function loc(id, displayName) {
  return { id, displayName };
}

function annunciators(overrides) {
  return {
    pwr: 'ANNUNCIATOR_STATE_NOMINAL',
    wpn: 'ANNUNCIATOR_STATE_NOMINAL',
    thr: 'ANNUNCIATOR_STATE_NOMINAL',
    shld: 'ANNUNCIATOR_STATE_NOMINAL',
    cool: 'ANNUNCIATOR_STATE_NOMINAL',
    qdrv: 'ANNUNCIATOR_STATE_NOMINAL',
    radr: 'ANNUNCIATOR_STATE_NOMINAL',
    prox: 'ANNUNCIATOR_STATE_NOMINAL',
    hit: 'ANNUNCIATOR_STATE_NOMINAL',
    misl: 'ANNUNCIATOR_STATE_NOMINAL',
    ...overrides,
  };
}

function powerState(overrides) {
  return {
    powerplants: true,
    engines: true,
    weapons: true,
    coolers: true,
    lifeSupport: true,
    gravityGenerators: true,
    sensors: true,
    shieldGenerators: true,
    shieldEmitters: true,
    ...overrides,
  };
}

function availability(active) {
  return { enabled: true, active: Boolean(active) };
}

function flightSettings() {
  return {
    ifcsCoupled: availability(true),
    ifcsEsp: availability(true),
    ifcsGravityCompensation: availability(true),
    ifcsGSafe: availability(true),
    ifcsCruiseMode: availability(false),
    ifcsSpacebreakEnablesBoost: false,
    ifcsSpeedLimiter: availability(false),
    ifcsProximityAssist: availability(true),
    ifcsProximityAssistLanding: availability(true),
    ifcsStability: availability(true),
    ifcsCore: availability(true),
    advancedHudEnabledScm: true,
    advancedHudEnabledNav: true,
    advancedHudLabels: true,
    coursePrediction: false,
    ifcsWindCompensation: availability(false),
    ifcsGSafeDisabledByBoost: false,
    ifcsCommandBehaviour: availability(true),
    flightLightAmplification: false,
  };
}

function weaponsSettings() {
  return {
    fallbackConvergenceDistance: false,
    magnifiedUi: false,
    precisionLines: true,
    staggeredFire: false,
    useLagPips: false,
    useSinglePips: true,
    useFadingPips: false,
    gimbalsLocked: false,
  };
}

/**
 * Scripted ~96s demo loop covering combat, survival, jurisdiction, CrimeStat,
 * contracts, and aUEC payouts. Contract details are sent only when revision changes.
 */
class DemoSimulator {
  constructor() {
    this.sequence = 0;
    this.startedAt = Date.now();
    this.lastRevision = 0;
    this.lastEventKey = '';
    this.cycle = 0;
    this.enginesPowered = true;
  }

  reset() {
    this.sequence = 0;
    this.startedAt = Date.now();
    this.lastRevision = 0;
    this.lastEventKey = '';
    this.cycle = 0;
    this.enginesPowered = true;
  }

  applyAction(actionName) {
    const name = String(actionName || '');
    if (name === 'v_power_toggle_thrusters') this.enginesPowered = !this.enginesPowered;
    else if (name === 'v_power_set_thrusters_on') this.enginesPowered = true;
    else if (name === 'v_power_set_thrusters_off') this.enginesPowered = false;
  }

  nextFrame() {
    this.sequence += 1;
    const elapsed = Date.now() - this.startedAt;
    const loopMs = 96000;
    const t = elapsed % loopMs;
    const cycle = Math.floor(elapsed / loopMs);
    if (cycle !== this.cycle) {
      this.cycle = cycle;
      this.lastRevision = 0;
      this.lastEventKey = '';
    }

    const phase = t / 1000;
    let shields = 1;
    let hull = 0.91;
    let decoy = 24;
    let noise = 18;
    let health = 100;
    let oxygen = 100;
    let hunger = 82;
    let thirst = 78;
    let bodyTemp = 36.8;
    let crimeStat = 0;
    let armistice = false;
    let jurisdiction = loc('UEE', 'UEE');
    let hierarchy = [loc('STANTON', 'Stanton'), loc('CRUSADER', 'Crusader'), loc('ORBIT', 'Crusader orbit')];
    let balance = 125000 + cycle * 18500;
    let speed = 180 + Math.sin(phase / 3) * 40;
    let heading = (phase * 12) % 360;
    let altitude = 11800 + Math.sin(phase / 5) * 1400;
    let radarAltitude = Math.max(80, altitude - 220);
    let verticalSpeedIndicator = Math.cos(phase / 5) * 22;
    let events = [];
    let revision = 1;
    let title = 'Covalex cargo haul';
    let objective = 'Collect 4/8 processed food crates at Port Olisar';
    let completed = 0;
    let total = 3;
    let contractId = 'demo-covalex-haul';
    let sendContract = true;
    let ann = {};
    let power = {};
    let locationName = 'Crusader orbit';
    let quantumTravel = {
      state: 'QUANTUM_TRAVEL_STATE_IDLE',
      spoolRatio: 0,
      calibrationRatio: 0,
    };
    let hydrogenFuel = 0.74;
    let quantumFuel = 0.61;
    let gear = 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED';
    let vtol = 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED';
    let transformation = 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED';
    let landed = false;
    let masterMode = 'VEHICLE_MASTER_MODE_SCM';
    let boostEngaged = false;
    let boostReserves = 0.82;
    const contractEndsAt = this.startedAt + cycle * loopMs + 11 * 60 * 1000;

    if (phase < 8) {
      shields = 1;
      objective = 'Collect 4/8 processed food crates at Port Olisar';
    } else if (phase < 18) {
      shields = 0.72 - (phase - 8) * 0.025;
      hull = Math.max(0.74, 0.91 - (phase - 8) * 0.012);
      decoy = 24 - Math.floor((phase - 8) * 1.2);
      noise = 18 - Math.floor((phase - 8) * 0.6);
      ann = { hit: 'ANNUNCIATOR_STATE_MAJOR_FLASHING', shld: 'ANNUNCIATOR_STATE_MINOR_ON' };
      speed = 240;
      hydrogenFuel = Math.max(0.42, 0.74 - (phase - 8) * 0.02);
      boostEngaged = true;
      boostReserves = Math.max(0.28, 0.82 - (phase - 8) * 0.04);
    } else if (phase < 26) {
      shields = 0.22;
      hull = 0.74;
      decoy = 6;
      noise = 4;
      ann = { misl: 'ANNUNCIATOR_STATE_MAJOR_ON', shld: 'ANNUNCIATOR_STATE_MAJOR_FLASHING' };
    } else if (phase < 32) {
      shields = 0;
      hull = 0.68;
      decoy = 0;
      noise = 0;
      ann = { shld: 'ANNUNCIATOR_STATE_MAJOR_ON' };
      power = { shieldEmitters: false };
    } else if (phase < 40) {
      shields = 0.85;
      hull = 0.68;
      decoy = 16;
      noise = 12;
      armistice = true;
      jurisdiction = loc('CRUSADER', 'Crusader Industries');
      hierarchy = [loc('STANTON', 'Stanton'), loc('CRUSADER', 'Crusader'), loc('OLISAR', 'Port Olisar')];
      locationName = 'Port Olisar';
      revision = 2;
      objective = 'Deliver processed food to Port Olisar';
      completed = 1;
      gear = 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED';
      vtol = 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED';
      landed = true;
      masterMode = 'VEHICLE_MASTER_MODE_NAVIGATION';
      speed = 6;
      altitude = 18;
      radarAltitude = 12;
      verticalSpeedIndicator = 0;
    } else if (phase < 48) {
      armistice = false;
      jurisdiction = loc('NINE_TAILS', 'Nine Tails');
      hierarchy = [loc('STANTON', 'Stanton'), loc('YELA', 'Yela'), loc('BELT', 'Yela asteroid belt')];
      crimeStat = 2;
      revision = 2;
      objective = 'Deliver processed food to Port Olisar';
      completed = 1;
    } else if (phase < 58) {
      crimeStat = 3;
      health = 62 - (phase - 48);
      oxygen = 55 - (phase - 48) * 1.5;
      hunger = 28;
      thirst = 24;
      bodyTemp = 34.2;
      jurisdiction = loc('NINE_TAILS', 'Nine Tails');
      hierarchy = [loc('STANTON', 'Stanton'), loc('YELA', 'Yela'), loc('BELT', 'Yela asteroid belt')];
      revision = 3;
      title = 'Bounty: Nine Tails lieutenant';
      contractId = 'demo-bounty-nt';
      objective = 'Eliminate the bounty target near Yela';
      completed = 0;
      total = 2;
      shields = 0.48;
    } else if (phase < 64) {
      health = 18;
      oxygen = 22;
      hunger = 22;
      thirst = 18;
      bodyTemp = 39.6;
      crimeStat = 3;
      jurisdiction = loc('NINE_TAILS', 'Nine Tails');
      hierarchy = [loc('STANTON', 'Stanton'), loc('YELA', 'Yela'), loc('BELT', 'Yela asteroid belt')];
      revision = 3;
      title = 'Bounty: Nine Tails lieutenant';
      contractId = 'demo-bounty-nt';
      objective = 'Eliminate the bounty target near Yela';
      shields = 0.4;
    } else if (phase < 70) {
      health = 100;
      oxygen = 100;
      crimeStat = 0;
      jurisdiction = loc('NINE_TAILS', 'Nine Tails');
      hierarchy = [loc('STANTON', 'Stanton'), loc('YELA', 'Yela'), loc('BELT', 'Yela asteroid belt')];
      revision = 3;
      title = 'Bounty: Nine Tails lieutenant';
      contractId = 'demo-bounty-nt';
      objective = 'Return to a clinic';
    } else if (phase < 82) {
      revision = 4;
      title = 'Bounty: Nine Tails lieutenant';
      contractId = 'demo-bounty-nt';
      objective = 'Collect the bounty payout';
      completed = 2;
      total = 2;
      jurisdiction = loc('NINE_TAILS', 'Nine Tails');
      hierarchy = [loc('STANTON', 'Stanton'), loc('YELA', 'Yela'), loc('BELT', 'Yela asteroid belt')];
      locationName = 'Yela asteroid belt';
      const routeM = 42382616621;
      if (phase < 74) {
        const spool = Math.max(0, Math.min(1, (phase - 70) / 4));
        quantumTravel = {
          state: 'QUANTUM_TRAVEL_STATE_ALIGNING',
          spoolRatio: spool,
          calibrationRatio: spool,
          destination: loc('AREA18', 'Area18'),
        };
      } else {
        const left = Math.max(0, (82 - phase) / 8);
        quantumTravel = {
          state: 'QUANTUM_TRAVEL_STATE_TRAVELING',
          spoolRatio: 1,
          calibrationRatio: 1,
          destination: loc('AREA18', 'Area18'),
          etaSeconds: Math.max(0, 82 - phase),
          remainingDistanceM: routeM * left,
        };
        speed = 0.2 * 299792458;
        altitude = 42000;
        radarAltitude = 41800;
        verticalSpeedIndicator = 0;
      }
    } else {
      sendContract = false;
      revision = 0;
      balance = 125000 + cycle * 18500 + 18500;
      jurisdiction = loc('UEE', 'UEE');
      hierarchy = [loc('STANTON', 'Stanton'), loc('ARCCORP', 'ArcCorp'), loc('AREA18', 'Area18')];
      armistice = true;
    }

    // Live telemetry reports only the system while the player is seated and flying.
    // Keep the named place at each stop, then drop back to the system so the map
    // has to hold the last named location and follow quantum travel from there.
    const stopped = (phase >= 32 && phase < 40) || phase >= 82;
    const justArrived = (phase >= 40 && phase < 42) || (phase >= 0 && phase < 2);
    if (!stopped && !justArrived) {
      hierarchy = [loc('STANTON', 'Stanton')];
    }

    let eventKey = '';
    if (phase >= 58 && phase < 64) eventKey = 'downed';
    else if (phase >= 64 && phase < 66) eventKey = 'dead';
    else if (phase >= 66 && phase < 70) eventKey = 'respawn';
    if (eventKey && eventKey !== this.lastEventKey) {
      const type = eventKey === 'downed'
        ? 'GAME_EVENT_TYPE_ACTOR_DOWNED'
        : eventKey === 'dead'
          ? 'GAME_EVENT_TYPE_ACTOR_DEAD'
          : 'GAME_EVENT_TYPE_ACTOR_RESPAWN';
      events = [type];
      this.lastEventKey = eventKey;
    } else if (!eventKey) {
      this.lastEventKey = '';
    }

    const detailsNeeded = sendContract && revision !== this.lastRevision;
    if (detailsNeeded) this.lastRevision = revision;
    if (!sendContract) this.lastRevision = 0;

    const frame = {
      header: {
        sequence: this.sequence,
        gameTimeUnixMs: Date.now(),
      },
      game: {
        state: 'GAME_STATE_IN_GAME',
        menuOpen: false,
        gameMode: 'SC_Default',
        debug: {
          shardId: 'pub_use1b_demo_1',
          shardName: 'US East 1',
          network: {
            pingMs: 42,
            packetLossPercent: 0,
            bitsPerSecondIn: 180000,
            bitsPerSecondOut: 64000,
          },
          server: {
            fps: 30,
            minFrameTimeMs: 28,
            maxFrameTimeMs: 41,
            hitchCount: 0,
          },
        },
      },
      actor: {
        vitals: {
          health: gauge(health, 100),
          oxygen: gauge(Math.max(0, oxygen), 100),
          hunger: gauge(hunger, 100),
          thirst: gauge(thirst, 100),
          bodyTemperature: gauge(bodyTemp, 45),
          heartRate: 72 + (100 - health) * 0.4,
          gravity: 1,
          pressure: 1,
          intoxicationLevel: 0,
        },
        state: {
          locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED',
          crewRole: 'ACTOR_CREW_ROLE_PILOT',
          seatName: 'Pilot',
          uecBalance: Math.round(balance),
          operatorMode: 'ACTOR_OPERATOR_MODE_COMBAT',
          location: {
            hierarchy,
            jurisdiction,
            armisticeZone: armistice,
          },
          crimeStat,
          playerName: 'DemoPilot',
        },
        environment: {
          externalTemperature: 21,
          ambientRadiationRate: 0,
          breathableAtmosphere: true,
        },
      },
      vehicle: {
        state: {
          name: 'Anvil Hornet F7C',
          className: 'ANVL_Hornet_F7C',
          manufacturer: 'Anvil Aerospace',
          type: 'VEHICLE_TYPE_SPACESHIP',
          lightsEnabled: true,
          doors: {
            openState: 'DOOR_OPEN_STATE_CLOSED',
            lockState: 'DOOR_LOCK_STATE_UNLOCKED',
          },
          annunciators: annunciators(ann),
          power: powerState({ ...power, engines: this.enginesPowered }),
          flight: {
            state: {
              isLanded: landed,
              gear,
              vtol,
              transformation,
            },
            settings: flightSettings(),
            instruments: {
              speed,
              hydrogenFuel,
              quantumFuel,
              altitude,
              radarAltitude,
              verticalSpeedIndicator,
              atmosphericDensity: 0,
              heading,
              boost: {
                engaged: boostEngaged,
                output: boostEngaged ? 0.74 : 0,
                reserves: boostReserves,
                critical: boostReserves <= 0.15,
              },
            },
          },
          masterMode: {
            mode: masterMode,
            spooled: true,
          },
          shields: {
            level: Math.max(0, Math.min(1, shields)),
            faces: [shields, shields * 0.9, shields * 0.95, shields * 0.92],
          },
          health: hull,
          quantumTravel,
        },
      },
      weapons: {
        presetIndex: 0,
        presetName: 'All Weapons',
        settings: weaponsSettings(),
        weapons: [{ name: 'CF-227 Badger Laser Repeater', isPowered: true, readyToFire: true, containedInPreset: true }],
        countermeasures: [
          { type: 'COUNTERMEASURE_TYPE_DECOY', amount: Math.max(0, decoy) },
          { type: 'COUNTERMEASURE_TYPE_NOISE', amount: Math.max(0, noise) },
        ],
      },
    };

    if (sendContract) {
      frame.actor.state.trackedContract = { revision };
      if (detailsNeeded) {
        frame.actor.state.trackedContract.details = {
          contractId,
          title,
          giverName: title.startsWith('Bounty') ? 'Bounty Hunters Guild' : 'Covalex',
          currentObjective: { text: objective },
          objectivesCompleted: completed,
          objectivesTotal: total,
          endsAtUnixMs: contractEndsAt,
        };
      }
    }

    if (events.length) {
      frame.events = { events: events.map((type) => ({ type })) };
    }

    frame._demoLocation = locationName;
    return frame;
  }
}

function sampleTestFrames() {
  const sim = new DemoSimulator();
  const frames = [];
  const originalNow = Date.now;
  let fake = 1_700_000_000_000;
  Date.now = () => fake;
  sim.startedAt = fake;
  for (let i = 0; i < 8; i += 1) {
    frames.push(sim.nextFrame());
    fake += 50;
  }
  Date.now = originalNow;
  return frames;
}

module.exports = { DemoSimulator, sampleTestFrames };
