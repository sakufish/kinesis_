import asyncio
from bleak import BleakScanner, BleakClient

DEVICE_NAME = "BMX160_IMU"


async def main():
    print("Scanning for Arduino...")

    devices = await BleakScanner.discover(timeout=10)

    device = next(
        (d for d in devices if d.name == DEVICE_NAME),
        None
    )

    if device is None:
        print("Arduino not found!")
        return

    print("Connecting to", device.name)

    async with BleakClient(device) as client:
        print("\nCONNECTED SUCCESSFULLY!")

        print("\n===== BLUETOOTH SERVICES =====")

        for service in client.services:
            print("\nService UUID:", service.uuid)

            for characteristic in service.characteristics:
                print("  Characteristic UUID:", characteristic.uuid)
                print("  Properties:", characteristic.properties)

        print("\n===== END OF LIST =====")


if __name__ == "__main__":
    asyncio.run(main())