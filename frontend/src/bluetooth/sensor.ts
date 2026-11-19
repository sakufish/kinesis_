const SERVICE = '19b10000-e8f2-537e-4f6c-d104768a1214'
const vitals_char = '19b10000-e8f2-537e-4f6c-d104768a1214'

export interface Vitals {t: number; bpm: number|null}

export async function connect_sensors(on_Vitals: (v:Vitals) => void){
    const device = await navigator.bluetooth.requestDevice({
        filters: [{name: 'Tracker'}],
        optionalServices: [SERVICE],
    })

    try{
        const server = await device.gatt!.connect()
        const service = await server.getPrimaryService(SERVICE)

        const vit = await service.getCharacteristic(vitals_char)
        vit.addEventListener('characteristicvaluechanged', (e) => {
            const dv = (e.target as BluetoothRemoteGATTCharacteristic).value!
            on_Vitals({
                t:performance.now(),
                bpm: dv.getUint8(2) ? dv.getUint8(0):null,
            })
        })
        await vit.startNotifications()
    } catch (error){
        device.gatt?.disconnect()
        throw error
    }

    return device
}