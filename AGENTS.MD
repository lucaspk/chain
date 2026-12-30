- Sempre que encontrar um problema, crie um teste que o reproduz e só depois implemente o fix.
- Ao final, faz commit e push.
- Use TDD de forma estrita.
- Testes devem focar em testar comportamentos para encontrar bugs e não apenas executar linhas.

## Abertura rápida e retomada em PWAs

- Trate restauração de sessão, sessão confirmada e ausência de sessão como estados diferentes. Nunca mostre o formulário de login enquanto ainda estiver restaurando uma sessão persistida.
- Em reaberturas, mostre os dados locais da última sessão permitida assim que o armazenamento local responder. A primeira tela útil não deve aguardar rede, renovação de token, SDK remoto ou sincronização.
- Uma referência local da última sessão serve apenas para a experiência de abertura. Não grave tokens nessa referência e não a use para autorizar acesso ao servidor. Confirme a sessão pelo provedor antes de iniciar tráfego autenticado; mantenha as permissões nas regras do backend.
- Permita alterações locais durante a restauração quando o produto permitir uso offline. Persista cada alteração e sua pendência antes de informar sucesso. Envie a fila em segundo plano após confirmar a sessão e só informe sincronização concluída depois da confirmação do servidor.
- Falta de rede não equivale a logout: mantenha a experiência local disponível e retome a confirmação da sessão ao recuperar a conexão. Sessão ausente, recusada ou revogada deve ocultar os dados e mostrar o login.
- Ao sair, remova a referência local de sessão imediatamente, antes de qualquer operação assíncrona. Ignore respostas de autenticação atrasadas que poderiam reabrir o app. Em apps com várias contas, isole dados e pendências por usuário.
- Sirva o shell, JavaScript, CSS e fontes a partir do cache da PWA sem esperar a rede. Evite recursos externos que bloqueiem a primeira pintura. Versione o cache para distribuir atualizações sem exigir que o usuário apague os dados.
- Antes de corrigir, reproduza a falha com testes de reabertura, autenticação lenta ou pendente, falta de rede, logout e rejeição de sessão. Verifique que dados e ações locais aparecem antes de a autenticação/sincronização terminar e que nenhuma operação remota usa apenas a referência local.
- Teste a visibilidade real do login e a abertura em navegador, além dos testes de DOM simulado: regras CSS podem sobrepor o atributo `hidden`. Cubra também o cache respondendo com a rede indisponível. Não declare validação em iPhone ou PWA instalada sem executar nesse ambiente.
