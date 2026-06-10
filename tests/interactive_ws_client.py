import asyncio
import websockets
import json


async def async_input(prompt: str):
    # Run synchronous input() in a separate thread to not block the asyncio event loop
    return await asyncio.to_thread(input, prompt)


async def run_websocket_client():
    uri = "ws://localhost:8000/chat/ws"

    # Store the conversation history here
    chat_history = []

    try:
        async with websockets.connect(uri) as websocket:
            print(f"Connected to {uri}")
            print("Type 'quit' or 'exit' to stop the chat.\n")

            while True:
                # 1. Get user input
                user_text = await async_input("You: ")

                if user_text.strip().lower() in ["quit", "exit"]:
                    break
                if not user_text.strip():
                    continue

                # 2. Add user message to history
                chat_history.append({"role": "user", "content": user_text})

                # 3. Create payload with the entire history
                payload = {"messages": chat_history, "prompt_version": "default"}

                # 4. Send the payload
                await websocket.send(json.dumps(payload))

                # 5. Wait for the response
                response = await websocket.recv()

                try:
                    parsed = json.loads(response)

                    if "error" in parsed:
                        print(f"\nServer Error: {parsed['error']}\n")
                        # Pop the last message so the user can try again without breaking history
                        chat_history.pop()
                    else:
                        bot_text = parsed.get("response", "")
                        print(f"Assistant: {bot_text}\n")

                        # 6. Add the assistant's response to the history so context is preserved!
                        chat_history.append({"role": "assistant", "content": bot_text})

                except json.JSONDecodeError:
                    print(f"\nReceived raw text: {response}\n")

    except ConnectionRefusedError:
        print(
            "Connection refused. Make sure your FastAPI server is running on port 8000!"
        )
    except websockets.exceptions.ConnectionClosed:
        print("\nConnection closed by server.")


if __name__ == "__main__":
    try:
        asyncio.run(run_websocket_client())
    except KeyboardInterrupt:
        print("\nChat terminated.")
