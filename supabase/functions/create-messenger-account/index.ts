import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

async function getUserIdAndOrgId(req: Request, supabaseClient: SupabaseClient): Promise<{ userId: string; orgId: string }> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) throw new Error('Отсутствует заголовок авторизации');

  const { data: { user }, error: userError } = await supabaseClient.auth.getUser(authHeader.replace('Bearer ', ''));
  if (userError || !user) throw new Error('Неверный токен');

  const { data: userRecord, error: dbError } = await supabaseClient
    .from('users')
    .select('org_id')
    .eq('auth_user_id', user.id)
    .single();

  if (dbError || !userRecord || !userRecord.org_id) throw new Error('Пользователь не привязан к организации');
  
  return { userId: user.id, orgId: userRecord.org_id };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
      }
    });
  }

  try {
    const { accountName, channelType, knowledgeBaseId } = await req.json();
    
    if (!accountName || !channelType) {
      throw new Error('Необходимо указать имя агента и тип канала.');
    }

    const adminClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { orgId } = await getUserIdAndOrgId(req, adminClient);

    // ШАГ 1: Проверяем, что база знаний принадлежит организации
    if (knowledgeBaseId) {
      const { data: kb, error: kbError } = await adminClient
        .from('knowledge_bases')
        .select('id')
        .eq('id', knowledgeBaseId)
        .eq('org_id', orgId)
        .single();

      if (kbError || !kb) {
        throw new Error('База знаний не найдена или у вас нет прав доступа.');
      }
    }

    // ШАГ 2: Создаем новый аккаунт мессенджера (агента)
    const { data: newAccount, error: accountError } = await adminClient
      .from('messenger_accounts')
      .insert({
        org_id: orgId,
        account_name: accountName,
        channel_type: channelType
      })
      .select('id')
      .single();

    if (accountError) throw accountError;

    // ШАГ 3: Создаем для него базовую конфигурацию бота
    const { error: configError } = await adminClient
      .from('bot_configurations')
      .insert({ messenger_account_id: newAccount.id });

    if (configError) throw configError;

    // ШАГ 4: Если передана база знаний, связываем агента с ней
    if (knowledgeBaseId) {
      const { error: kbLinkError } = await adminClient
        .from('knowledge_base_agents')
        .insert({
          knowledge_base_id: knowledgeBaseId,
          messenger_account_id: newAccount.id
        });

      if (kbLinkError) throw kbLinkError;
    }

    return new Response(
      JSON.stringify({
        success: true,
        account: newAccount
      }),
      {
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        status: 200
      }
    );

  } catch (error) {
    console.error('Error in create-messenger-account:', error);
    
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        status: 400
      }
    );
  }
});
