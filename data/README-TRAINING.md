# Wellness model training – Face, Voice, Chat

The app uses **three data sources** to drive behavior. There is no separate “training run”; the data is used at runtime.

| Input        | Training data                    | What it does |
|-------------|-----------------------------------|--------------|
| **Face**    | `data/face-emotion-training.ts`   | Emotion labels and confidence levels shown below the camera video. |
| **Voice**   | Same as Chat                      | Voice input is transcribed (browser), then responses come from chat training. |
| **Chat**    | `data/chat-training.ts`           | User text is matched to training pairs; assistant replies use that or fallbacks. |

## Chat (and voice) – how it works

- **Dataset:** `data/chat-training.ts` exports `TRAINING_DATASET`: an array of `{ user: "...", assistant: "..." }` pairs.
- **At runtime:** When the user sends a message (typed or from voice), the app matches it against the `user` phrases (by keywords). If there’s a match, it uses the corresponding `assistant` reply; otherwise it picks randomly from the fallback responses in the chat page.

## Face emotion – how it works

- **Dataset:** `data/face-emotion-training.ts` exports `FACE_EMOTION_LABELS`: emotion names and confidence percentages.
- **At runtime:** When the camera is on, the app shows the **video** and **emotion level** below it (current emotion + %), plus a list of all trained emotion levels. The assistant message uses the current detected emotion from this data.

## How to “train” / update behavior

1. **Edit the dataset**  
   Open `data/chat-training.ts` and:
   - Add new pairs: `{ user: "words users might say", assistant: "Your reply here." }`
   - Change existing `assistant` text to change replies.
   - The `user` string is used for keyword matching (e.g. "anxious work" matches messages containing “anxious” or “work”).

2. **Use it in the app**  
   No extra step. Save the file and:
   - In development: refresh the app (or let the dev server reload).
   - After a production build: run `npm run build` again and redeploy.

## 2M + 200M lines – chat, conversational AI, YOLO (auto-train, full scale)

- **Chat 2M:** `data/chat-training-2m.ts` – `TOTAL_CHAT_LINES = 2_000_000`, `getChatTrainingPairAt(index)`.
- **Chat & conversational AI 200M:** `data/chat-training-20m.ts` – `TOTAL_CHAT_20M` / `TOTAL_CONVERSATIONAL_AI_LINES = 200_000_000`, `getChat20mPairAt(index)`. Same dataset for both chat and voice/conversational AI (400×250×2000 pairs).
- **YOLO / face 2M:** `data/face-emotion-training-2m.ts` – `TOTAL_YOLO_LINES = 2_000_000`, `getYoloTrainingRowAt(index)`.

**Auto-train commands:**
- **Full (recommended):** `npm run train` or `npm run generate-training` – writes `data/generated/chat-2m.jsonl`, `chat-20m.jsonl`, `conversational-ai-20m.jsonl` (200M lines each for chat/conversational AI), and `yolo-2m.jsonl`.
- **Quick (fast validation):** `npm run train:quick` – writes quick samples (~100k–500k lines per file) to `*-quick.jsonl`.
- **Same as full:** `npm run train:auto` – same as `npm run train`.

## Using this data for real model fine-tuning

To train an external model (e.g. your chosen provider):

1. Export `TRAINING_DATASET` to JSONL in the format your provider expects (e.g. `{"messages": [{"role": "user", "content": "..."}, {"role": "assistant", "content": "..."}]}` per line).
2. Use the provider’s fine-tuning API of your choice with that file.
3. Change the app to call your fine-tuned model API instead of the in-app `getResponseForUser` logic.
