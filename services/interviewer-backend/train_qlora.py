"""
SamadhanSetu Offline QLoRA Fine-Tuning & Evaluation Worker.
Runs strictly as a background/offline GPU job—never inside Next.js or live interviews.
Requires: NVIDIA GPU (>= 24 GB VRAM for Qwen3-8B QLoRA), torch, transformers, peft, trl, bitsandbytes, datasets.
"""
import argparse
import hashlib
import json
import os
import sys
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description="SamadhanSetu QLoRA Fine-Tuning Worker")
    parser.add_argument("--dataset", required=True, help="Path to versioned dataset directory (containing train.jsonl, val.jsonl)")
    parser.add_argument("--base-model", default="Qwen/Qwen3-8B-Instruct", help="Base open-weight HuggingFace model")
    parser.add_argument("--output-dir", default="./models/interviewer-lora", help="Output adapter directory")
    parser.add_argument("--epochs", type=int, default=2)
    parser.add_argument("--lr", type=float, default=2e-4)
    args = parser.parse_args()

    train_path = Path(args.dataset) / "train.jsonl"
    val_path = Path(args.dataset) / "val.jsonl"
    if not train_path.exists():
        print(f"ERROR: Training dataset not found at {train_path}", file=sys.stderr)
        sys.exit(1)

    try:
        import torch
        from datasets import load_dataset
        from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training
        from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig, TrainingArguments
        from trl import SFTTrainer
    except ImportError as exc:
        print(f"ERROR: Missing ML dependency ({exc}). Install torch, transformers, peft, trl, bitsandbytes, datasets.", file=sys.stderr)
        sys.exit(2)

    if not torch.cuda.is_available():
        print("ERROR: CUDA GPU is required for QLoRA fine-tuning of 8B instruction models.", file=sys.stderr)
        sys.exit(3)

    bnb_config = BitsAndBytesConfig(
        load_in_4bit=True,
        bnb_4bit_quant_type="nf4",
        bnb_4bit_compute_dtype=torch.bfloat16,
        bnb_4bit_use_double_quant=True,
    )

    tokenizer = AutoTokenizer.from_pretrained(args.base_model, trust_remote_code=True)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    model = AutoModelForCausalLM.from_pretrained(
        args.base_model,
        quantization_config=bnb_config,
        device_map="auto",
        trust_remote_code=True,
    )
    model = prepare_model_for_kbit_training(model)

    lora_config = LoraConfig(
        r=16,
        lora_alpha=32,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
    )
    model = get_peft_model(model, lora_config)

    data_files = {"train": str(train_path)}
    if val_path.exists() and val_path.stat().st_size > 0:
        data_files["validation"] = str(val_path)
    ds = load_dataset("json", data_files=data_files)

    def format_example(ex):
        turns = ex.get("conversation")
        if turns is None:
            history = list(ex.get("history") or [])
            citizen_text = ex.get("citizen_text") or ""
            turns = history + ([{"role": "citizen", "text": citizen_text}] if citizen_text else [])
        target = json.dumps(
            {
                "intent": ex.get("expected_intent"),
                "field_updates": ex.get("expected_information") or ex.get("expected_fields") or {},
                "next_question": ex.get("expected_next_question") or ex.get("expected_next_key") or "",
                "domain_allowed": ex.get("domain_allowed", True),
            },
            ensure_ascii=False,
        )
        return {"text": f"Conversation:\n{json.dumps(turns, ensure_ascii=False)}\nTarget:\n{target}"}

    ds = ds.map(format_example)

    training_args = TrainingArguments(
        output_dir=args.output_dir,
        per_device_train_batch_size=2,
        gradient_accumulation_steps=4,
        num_train_epochs=args.epochs,
        learning_rate=args.lr,
        bf16=True,
        logging_steps=5,
        save_strategy="epoch",
        report_to="none",
    )

    trainer = SFTTrainer(
        model=model,
        train_dataset=ds["train"],
        eval_dataset=ds.get("validation"),
        dataset_text_field="text",
        args=training_args,
    )
    trainer.train()
    os.makedirs(args.output_dir, exist_ok=True)
    model.save_pretrained(args.output_dir)
    tokenizer.save_pretrained(args.output_dir)

    adapter_file = Path(args.output_dir) / "adapter_model.safetensors"
    checksum = hashlib.sha256(adapter_file.read_bytes()).hexdigest()[:16] if adapter_file.exists() else "unknown"
    print(json.dumps({"status": "TRAINED", "output_dir": args.output_dir, "checksum": checksum}))


if __name__ == "__main__":
    main()
