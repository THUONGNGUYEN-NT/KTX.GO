"use client";

import { useState } from "react";
import { askKtxGoAssistant } from "@/lib/services/ai";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Bot, Send } from "lucide-react";

interface QaMessage {
  role: "user" | "assistant";
  text: string;
}

const SAMPLE_QUESTIONS = [
  "Hủy chuyến sát giờ bị trừ bao nhiêu điểm?",
  "Check-in GPS 200m hoạt động thế nào?",
  "Xe bị xẹp lốp có khiếu nại No-Show được không?",
  "Trung tâm KTX có chịu trách nhiệm chuyến đi không?",
];

export function KtxAiAssistant() {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<QaMessage[]>([
    {
      role: "assistant",
      text: "Xin chào! Mình là Trợ lý AI quy chế KTXGo. Bạn có thể hỏi về quy chế hủy chuyến 3 mốc, Check-in GPS 200m, No-Show, tiền xăng hoặc quyền lợi an toàn.",
    },
  ]);
  const [loading, setLoading] = useState(false);

  const handleAsk = async (textToAsk?: string) => {
    const q = (textToAsk ?? question).trim();
    if (!q || loading) return;
    if (!textToAsk) setQuestion("");

    setMessages((prev) => [...prev, { role: "user", text: q }]);
    setLoading(true);

    const res = await askKtxGoAssistant(q);
    setMessages((prev) => [...prev, { role: "assistant", text: res.answer }]);
    setLoading(false);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-lg font-bold text-[#0f172a]">
              Trợ lý AI Hỏi đáp Quy chế KTXGo
            </h2>
            <p className="text-xs font-normal text-[#475569]">
              Kết nối NVIDIA NIM API qua Supabase Edge Function kèm tri thức quy chế KTXGo chuẩn.
            </p>
          </div>
          <Bot className="h-5 w-5 shrink-0 text-[#0f766e]" />
        </div>

        <div className="h-80 space-y-2.5 overflow-y-auto rounded-lg bg-[#f1f5f9] p-3">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[82%] rounded-lg px-3 py-2 text-sm font-normal ${
                  m.role === "user"
                    ? "bg-[#0f766e] text-white"
                    : "bg-white text-[#0f172a]"
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_QUESTIONS.map((q) => (
              <Button
                key={q}
                variant="subtle"
                onClick={() => handleAsk(q)}
                className="px-2.5 py-1.5 text-xs font-normal"
              >
                {q}
              </Button>
            ))}
          </div>
          <p className="text-xs font-normal text-[#475569]">
            Chọn nhanh câu hỏi mẫu hoặc tự nhập thắc mắc của bạn bên dưới.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk();
          }}
          className="space-y-1.5"
        >
          <Label htmlFor="ai-question">Câu hỏi của bạn</Label>
          <div className="flex items-center gap-2">
            <Input
              id="ai-question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Hỏi về quy chế hủy chuyến, GPS, No-Show..."
            />
            <Button type="submit" disabled={loading} className="shrink-0">
              <Send className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-xs font-normal text-[#475569]">
            {loading
              ? "Trợ lý AI đang trả lời..."
              : "Giải đáp tức thì mọi quy định vận hành của KTXGo."}
          </p>
        </form>
      </Card>
    </div>
  );
}
