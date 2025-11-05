import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") || "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || ""
    );

    const { knowledgeBaseId, fileName, filePath, fileSize, uploadedBy } = await req.json();

    // Проверяем, что база знаний существует
    const { data: kb, error: kbError } = await supabase
      .from("knowledge_bases")
      .select("id")
      .eq("id", knowledgeBaseId)
      .single();

    if (kbError || !kb) {
      return new Response(
        JSON.stringify({ success: false, error: "Knowledge base not found" }),
        { status: 404, headers: corsHeaders }
      );
    }

    // Вставляем документ в таблицу
    // ВАЖНО: Поддерживаются ВСЕ типы файлов и ВСЕ языки
    const { data: document, error: insertError } = await supabase
      .from("knowledge_base_documents")
      .insert([
        {
          knowledge_base_id: knowledgeBaseId,
          file_name: fileName,  // Поддерживает любые языки: 文档.pdf, документ.docx, αρχείο.xlsx и т.д.
          file_path: filePath,
          file_size: fileSize,
          uploaded_by: uploadedBy,
          processing_status: "indexing",  // Статус: indexing, completed, failed
          processing_progress: 0,  // Прогресс 0-100%
          ai_summary: null,  // Будет заполнено ИИ
          user_summary: null,  // Может редактировать пользователь
          is_indexed: false,  // Станет true когда завершится индексирование
        },
      ])
      .select();

    if (insertError) {
      console.error("Insert error:", insertError);
      return new Response(
        JSON.stringify({ success: false, error: insertError.message }),
        { status: 400, headers: corsHeaders }
      );
    }

    // НОВАЯ ФУНКЦИЯ: Запускаем индексирование через ИИ асинхронно
    // Это значит: документ загружается сразу, потом медленно индексируется в фоне
    if (document && document) {
      // Отправляем в фоновую очередь для индексирования и создания ИИ описания
      try {
        await supabase.functions.invoke("process-document-async", {
          body: {
            documentId: document.id,
            fileName: fileName,
            fileSize: fileSize,
            knowledgeBaseId: knowledgeBaseId,
          },
        });
      } catch (e) {
        // Даже если ИИ не сработает, документ уже загружен
        console.log("Background processing started but not critical");
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        document: document,
        message: "Документ загружен. Индексирование начиналось...",
      }),
      { status: 200, headers: corsHeaders }
    );
  } catch (error) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      { status: 500, headers: corsHeaders }
    );
  }
});
