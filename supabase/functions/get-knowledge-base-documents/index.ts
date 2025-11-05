// Код для файла /supabase/functions/get-knowledge-base-documents/index.ts
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

async function getOrgId(req: Request, supabaseClient: SupabaseClient): Promise<string> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) throw new Error('Отсутствует заголовок авторизации');
  
  const { data: { user }, error: userError } = await supabaseClient.auth.getUser(authHeader.replace('Bearer ', ''));
  if (userError || !user) throw new Error('Неверный токен');

  const { data: userRecord, error: dbError } = await supabaseClient.from('users').select('org_id').eq('auth_user_id', user.id).single();
  if (dbError || !userRecord?.org_id) throw new Error('Пользователь не привязан к организации');
  
  return userRecord.org_id;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') { return new Response('ok', { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' } }); }
  
  try {
    const adminClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const orgId = await getOrgId(req, adminClient);

    const { knowledgeBaseId } = await req.json();
    if (!knowledgeBaseId) {
      throw new Error('Не предоставлен ID Базы Знаний.');
    }

    // Проверяем, что запрашиваемая База Знаний принадлежит организации пользователя
    const { data: kbData, error: permError } = await adminClient.from('knowledge_bases').select('id').eq('id', knowledgeBaseId).eq('org_id', orgId).single();
    if (permError || !kbData) throw new Error('База Знаний не найдена или у вас нет к ней доступа.');

    // Получаем все документы из этой Базы Знаний
    const { data: documents, error: dbError } = await adminClient
      .from('knowledge_base_documents')
      .select('*') // Забираем все поля, как вы и просили для интерфейса
      .eq('knowledge_base_id', knowledgeBaseId)
      .order('created_at', { ascending: false });

    if (dbError) throw dbError;

    return new Response(JSON.stringify({ documents }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }, status: 200,
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }, status: 400,
    });
  }
});