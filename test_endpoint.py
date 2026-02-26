import httpx
import os
import subprocess

try:
    import imageio_ffmpeg
except ImportError:
    print("imageio-ffmpeg is not installed.")
    exit(1)


def main():
    input_file = r"uploads\sample_conversation.mp3"

    if not os.path.exists(input_file):
        print(f"Error: The file {input_file} does not exist.")
        return

    trimmed_file = r"uploads\trimmed_sample.mp3"
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()

    print(f"Using ffmpeg from {ffmpeg_exe} to trim audio...")

    # Run ffmpeg to trim to first 15 seconds
    cmd = [ffmpeg_exe, "-y", "-i", input_file, "-t", "15", "-c", "copy", trimmed_file]

    try:
        subprocess.run(
            cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
        )
        print(f"Exported trimmed audio to {trimmed_file}")
    except subprocess.CalledProcessError as e:
        print(f"ffmpeg trimming failed: {e}")
        return

    print("Sending POST request to http://localhost:8000/transcribe/ ...")
    with open(trimmed_file, "rb") as f:
        files = {"file": f}
        # Increase timeout because transcription can take some time
        with httpx.Client(timeout=120.0) as client:
            response = client.post("http://localhost:8000/transcribe/", files=files)

    print(f"\nStatus Code: {response.status_code}")
    try:
        print("Response Body:")
        import json

        print(json.dumps(response.json(), indent=2))
    except Exception:
        print(response.text)


if __name__ == "__main__":
    main()
