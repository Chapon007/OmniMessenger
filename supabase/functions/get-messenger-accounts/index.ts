// НОВЫЙ КОД для /functions/create-messenger-account/index.ts
// ... (вспомогательная функция getUserIdAndOrgId остается без изменений) ...

serve(async (req) => {
  // ... (обработка OPTIONS и получение данных остаются без изменений) ...
  try {
    // ... (проверка данных и получение orgId) ...

    // ШАГ 1: Создаем новый аккаунт мессенджера (агента)
    const { data: newAccount, error: accountError } = await adminClient.from('messenger_accounts').insert({ org_id: orgId, account_name: accountName, channel_type: channelType }).select('id').single();
    if (accountError) throw accountError;

    // ШАГ 2: Создаем для него базовую конфигурацию бота
    const { error: configError } = await adminClient.from('bot_configurations').insert({ messenger_account_id: newAccount.id });
    if (configError) throw configError;

    // --- НОВОЕ ДОБАВЛЕНИЕ ---
    // ШАГ 3: Автоматически создаем для нового агента его первую, персональную Базу Знаний
    const { data: newKb, error: kbError } = await adminClient.from('knowledge_bases').insert({ org_id: orgId, name: `База знаний для "${accountName}"` }).select('id').single();
    if (kbError) throw kbError;

    // ШАГ 4: Сразу же связываем этого агента с его новой Базой Знаний
    const { error: kbLinkError } = await adminClient.from('knowledge_base_agents').insert({ knowledge_base_id: newKb.id, messenger_account_id: newAccount.id });
    if (kbLinkError) throw kbLinkError;
    // --- КОНЕЦ НОВОГО ДОБАВЛЕНИЯ ---

    return new Response(JSON.stringify({ success: true, account: newAccount }), { headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }, status: 200 });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), { headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }, status: 400 });
  }
});