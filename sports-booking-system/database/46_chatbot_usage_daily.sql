-- Chatbot token use per day (Vietnam date), per provider and model, so the team can see how much of the Gemini/Claude
-- quota a day costs. One row per day/provider/model, added to after every chatbot reply
-- (backend/src/modules/chatbot/chatbot.repository.ts recordUsage). quota_errors counts replies the provider refused
-- because the key ran out of quota or credit (the customer saw "Chatbot đã hết lượt dùng").

CREATE TABLE IF NOT EXISTS chatbot_usage_daily (
  usage_date DATE NOT NULL,
  provider VARCHAR(20) NOT NULL,
  model VARCHAR(80) NOT NULL,
  replies INTEGER NOT NULL DEFAULT 0,
  llm_calls INTEGER NOT NULL DEFAULT 0,
  input_tokens BIGINT NOT NULL DEFAULT 0,
  output_tokens BIGINT NOT NULL DEFAULT 0,
  thinking_tokens BIGINT NOT NULL DEFAULT 0,
  quota_errors INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (usage_date, provider, model)
);

-- Only the backend (table owner) reads and writes it; keep it out of Supabase's public REST API.
ALTER TABLE chatbot_usage_daily ENABLE ROW LEVEL SECURITY;
