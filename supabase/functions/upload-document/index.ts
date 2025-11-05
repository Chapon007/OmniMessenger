// Код для файла /supabase/functions/upload-document/index.ts
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

async function getUserIdAndOrgId(req: Request, supabaseClient: SupabaseClient): Promise<{ userId: string; orgId: string }> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) throw new Error('Отсутствует заголовок авторизации');
  
  const { data: { user }, error: userError } = await supabaseClient.auth.getUser(authHeader.replace('Bearer ', ''));
  if (userError || !user) throw new Error('Неверный токен');

  const { data: userRecord, error: dbError } = await supabaseClient.from('users').select('org_id').eq('auth_user_id', user.id).single();
  if (dbError || !userRecord?.org_id) throw new Error('Пользователь не привязан к организации');

  return { userId: user.id, orgId: userRecord.org_id };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' } });
  }

  try {
    const adminClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { orgId } = await getUserIdAndOrgId(req, adminClient);
    
    // 1. Извлекаем данные из FormData
    const formData = await req.formData();
    const file = formData.get('file') as File;
    const accountId = formData.get('accountId') as string;

    if (!file || !accountId) {
      throw new Error('Файл или ID агента не предоставлены.');
    }

    // 2. Проверяем права: принадлежит ли агент организации пользователя
    const { data: accountData, error: permError } = await adminClient
      .from('messenger_accounts')
      .select('id')
      .eq('id', accountId)
      .eq('org_id', orgId)
      .single();
    if (permError || !accountData) throw new Error('Агент не найден или у вас нет прав на его изменение.');

    // 3. Загружаем файл в Supabase Storage
    const filePath = `${accountId}/${file.name}`; // Путь вида: <id_агента>/<имя_файла>.docx
    const { error: uploadError } = await adminClient.storage
      .from('knowledge_base_documents')
      .upload(filePath, file);

    if (uploadError) {
      // Обрабатываем случай, если файл с таким именем уже существует
      if (uploadError.message.includes('duplicate key value violates unique constraint')) {
        throw new Error('Файл с таким именем уже существует для этого агента.');
      }
      throw uploadError;
    }

    // 4. Создаем запись о файле в нашей базе данных
    const { error: dbError } = await adminClient
      .from('knowledge_base_documents')
      .insert({
        messenger_account_id: accountId,
        file_name: file.name,
        file_path: filePath,
        file_size_bytes: file.size,
        processing_status: 'pending' // Статус "ожидает обработки"
      });
    
    if (dbError) throw dbError;

    return new Response(JSON.stringify({ success: true, message: "Файл успешно загружен и ожидает обработки." }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }, status: 200,
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }, status: 400,
    });
  }
});