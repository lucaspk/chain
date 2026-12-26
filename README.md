# chain

PWA para acompanhar hábitos, instalável e disponível offline depois do primeiro acesso.

## Executar

Sirva esta pasta por um servidor HTTP local (service workers não funcionam em `file://`). Por exemplo:

```sh
npx serve .
```

Abra o endereço informado no navegador. Os dados são salvos primeiro no banco de dados local.

## Modelo de dados

- **Hábito:** nome (obrigatório), ícone, intenção de implementação (opcional) e descrição (opcional), além de campos técnicos de identificação e criação.
- **Check-in:** conclusão diária separada do hábito, para que o registro de atividade não acrescente campos ao modelo do hábito.
- Toque no nome do hábito para abrir as ações: editar, pausar/retomar ou arquivar. Hábitos pausados ficam no final e não podem receber check-ins; hábitos arquivados podem ser restaurados.
- A exclusão de um hábito e de seus check-ins pede confirmação.
- Alterações locais aguardam a sincronização futura com Firebase. A integração ainda não foi implementada.

## Débito técnico — Firebase e autenticação

- Criar o projeto Firebase e configurar as credenciais em `firebase-config.js` (sem versionar segredos ou credenciais privadas; as chaves de configuração web do Firebase devem ser protegidas também por Authentication e Security Rules).
- Implementar Firebase Authentication com login social do Google e persistência/renovação da sessão.
- Implementar `syncPendingChanges()` em `firebase-sync.js`, incluindo sincronização em background da fila local, reenvio seguro/idempotente e atualização/limpeza da fila somente após confirmação do servidor.
- Definir o formato dos documentos de hábitos e check-ins no Firestore e manter a gravação local antes da sincronização quando a conexão estiver indisponível.
- Publicar e testar Firestore Security Rules: exigir usuário autenticado, provedor Google e `request.auth.token.email == "lucassdyas9@gmail.com"` (e `email_verified == true`); negar por padrão todas as outras leituras e gravações. Validar também as regras com o Firebase Emulator antes de publicar.
- A restrição do e-mail deve ser aplicada nas Security Rules, não apenas na interface: login Google sozinho não autoriza usuários e esconder ações no cliente não é controle de acesso.


# TODO
- organizar esses arquivos em dirs []
- tapa na ui e validar até ficar de uma forma que goste -> pedir ao chatgpt astra 6.3 para validar.
