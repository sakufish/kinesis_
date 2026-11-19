const SERVICE = '19b10000-e8f2-537e-4f6c-d104768a1214'
const VITALS_CHAR = '19b10002-e8f2-537e-4f6c-d104768a1214'
const MOTION_CHAR = '19b10003-e8f2-537e-4f6c-d104768a1214'

export const EXERCISES = ['Idle', 'Arm rainbows', 'Wall angels', 'Shoulder press', 'Bicep curl']

export interface Vitals { t: number; bpm: number | null }
export interface Motion { t: number; roll: number; pitch: number; exercise: number; reps: number }

export async function connect_sensors(
  onVitals: (v: Vitals) => void,
  onMotion: (m: Motion) => void,
) {
  const device = await navigator.bluetooth.requestDevice({
    filters: [{ name: 'FormTracker' }],
    optionalServices: [SERVICE],
  })

  try {
    const server = await device.gatt!.connect()
    const service = await server.getPrimaryService(SERVICE)

    const vit = await service.getCharacteristic(VITALS_CHAR)
    vit.addEventListener('characteristicvaluechanged', (e) => {
      const dv = (e.target as BluetoothRemoteGATTCharacteristic).value!
      // format is [bpm, spo2, bpmValid, spo2Valid]
      onVitals({
        t: performance.now(),
        bpm: dv.getUint8(2) ? dv.getUint8(0) : null,
      })
    })
    await vit.startNotifications()

    try {
      const mot = await service.getCharacteristic(MOTION_CHAR)
      mot.addEventListener('characteristicvaluechanged', (e) => {
        const dv = (e.target as BluetoothRemoteGATTCharacteristic).value!
        // format is [roll*10 int16, pitch*10 int16, exercise uint8, reps uint8]
        onMotion({
          t: performance.now(),
          roll: dv.getInt16(0, true) / 10,
          pitch: dv.getInt16(2, true) / 10,
          exercise: dv.getUint8(4),
          reps: dv.getUint8(5),
        })
      })
      await mot.startNotifications()
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'NotFoundError')) throw e
    }
  } catch (error) {
    device.gatt?.disconnect()
    throw error
  }

  return device
}