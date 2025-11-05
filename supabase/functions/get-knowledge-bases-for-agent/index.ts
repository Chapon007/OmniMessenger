// Код для файла /supabase/functions/get-knowledge-bases-for-agent/index.ts
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

async function getOrgId(req: Request, supabaseClient: SupabaseClient): Promise<string> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) throw new Error('Отсутствует заголовок авторизации');
  const { data: { user }, error } = await supabaseClient.auth.getUser(authHeader.replace('Bearer ', ''));
  if (error || !user) throw new Error('Неверный токен');
  const { data: userRecord, error: dbError } = await supabaseClient.from('users').select('org_id').eq('auth_user_id', user.id).single();
  if (dbError || !userRecord?.org_id) throw new Error('Пользователь не привязан к организации');
  return userRecord.org_id;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') { return new Response('ok', { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' } }); }
  
  try {
    const adminClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const orgId = await getOrgId(req, adminClient);

    const { accountId } = await req.json();
    if (!accountId) throw new Error('Не предоставлен ID агента.');

    const { data: account, error: permError } = await adminClient.from('messenger_accounts').select('id').eq('id', accountId).eq('org_id', orgId).single();
    if (permError || !account) throw new Error('Агент не найден или у вас нет к нему доступа.');

    const { data: knowledgeBases, error: dbError } = await adminClient
      .from('knowledge_base_agents')
      .select('knowledge_base_id, knowledge_bases(id, name)')
      .eq('messenger_account_id', accountId);

    if (dbError) throw dbError;

    return new Response(JSON.stringify({ knowledgeBases }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }, status: 200,
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }, status: 400,
    });
  }
});