import type { ComponentType, ReactNode } from "react";
import Link from "next/link";
import {
  Settings,
  FilePlus,
  Tags,
  Upload,
  RefreshCw,
  Clock3,
  Sparkles,
  AlertCircle,
  CalendarX,
  Move,
  AlertTriangle,
  LayoutGrid,
  CalendarDays,
  CheckSquare,
  Clock,
  Download,
  BarChart3,
  Users,
  Users2,
  Pencil,
  Lightbulb,
} from "lucide-react";

export const dynamic = "force-dynamic";

const SECTIONS = [
  { id: "config", label: "1. Configurar seu expediente" },
  { id: "categorias", label: "2. Categorias e espécies" },
  { id: "tarefas", label: "3. Cadastrar tarefas" },
  { id: "importar", label: "4. Importar a agenda (PDF)" },
  { id: "atualizar", label: "5. Atualizar a agenda (e sobrepor)" },
  { id: "horas", label: "6. Horas do mês, saldo livre e dias úteis" },
  { id: "plano", label: "7. Gerar o plano" },
  { id: "atrasadas", label: "8. Tarefas atrasadas" },
  { id: "dias", label: "9. Dias sem expediente (feriados/fim de semana)" },
  { id: "arrastar", label: "10. Arrastar e fixar" },
  { id: "sobrecarga", label: "11. Alerta de sobrecarga" },
  { id: "visoes", label: "12. Visões do plano" },
  { id: "calendario", label: "13. Agenda real x Calendário do plano" },
  { id: "editar", label: "14. Editar e voltar à tela anterior" },
  { id: "lote", label: "15. Edição em lote" },
  { id: "duracoes", label: "16. Durações automáticas" },
  { id: "exportar", label: "17. Exportar o plano" },
  { id: "equipes", label: "18. Equipes (admin)" },
  { id: "dashboard", label: "19. Dashboard e comparativos (admin)" },
  { id: "usuarios", label: "20. Usuários (admin)" },
  { id: "fluxo", label: "21. Fluxo recomendado" },
];

function Section({
  id,
  icon: Icon,
  title,
  children,
}: {
  id: string;
  icon: ComponentType<{ className?: string }>;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 rounded-lg border border-border bg-background p-5">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold tracking-tight">
        <Icon className="h-5 w-5 text-primary" />
        {title}
      </h2>
      <div className="space-y-2 text-sm leading-relaxed text-foreground/90">{children}</div>
    </section>
  );
}

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="ml-1 space-y-1.5">
      {items.map((it, i) => (
        <li key={i} className="flex gap-2">
          <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums">
            {i + 1}
          </span>
          <span>{it}</span>
        </li>
      ))}
    </ol>
  );
}

function Tip({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-md border border-cat-prazo/30 bg-cat-prazo/10 px-3 py-2 text-sm">
      💡 {children}
    </div>
  );
}

export default function ManualPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <header className="mb-6">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Ajuda</p>
        <h1 className="text-2xl font-semibold tracking-tight">Manual de uso</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A ideia é simples: você diz seu expediente, joga suas tarefas (manualmente ou pelo PDF do
          Astrea) e o app monta um plano realista respeitando prazos, capacidade líquida e feriados.
        </p>
      </header>

      {/* Índice */}
      <nav className="mb-8 rounded-lg border border-border bg-muted/30 p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Índice
        </p>
        <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`} className="text-sm text-primary hover:underline">
              {s.label}
            </a>
          ))}
        </div>
      </nav>

      <div className="space-y-4">
        <Section id="config" icon={Settings} title="1. Configurar seu expediente">
          <p>Antes de tudo, ajuste seus parâmetros — é a base de todo o cálculo.</p>
          <Steps
            items={[
              <>Abra <strong>Configurações</strong> no menu.</>,
              <>Defina <strong>horário de início e fim</strong> do dia, o <strong>almoço</strong> e eventuais <strong>intervalos</strong>.</>,
              <>Defina o <strong>buffer de intercorrências</strong> (tempo reservado para imprevistos por dia).</>,
              <>Nas <strong>regras por dia da semana</strong>, desative os dias que não trabalha (ex.: sábado/domingo) ou proíba certas categorias em dias específicos.</>,
            ]}
          />
          <Tip>
            A <strong>capacidade líquida</strong> de cada dia = expediente − almoço − intervalos −
            buffer. É quanto realmente sobra para tarefas.
          </Tip>
        </Section>

        <Section id="categorias" icon={Tags} title="2. Categorias e espécies">
          <p>Toda tarefa tem uma <strong>categoria</strong> de domínio jurídico:</p>
          <ul className="ml-4 list-disc space-y-1">
            <li><strong>Prazos</strong> — prazos judiciais. <strong>Análises são sempre Prazos</strong> e, por exigirem mais concentração, são agendadas de manhã.</li>
            <li><strong>Audiências</strong> — compromissos com horário marcado (editável).</li>
            <li><strong>Eventos</strong> — atendimentos e compromissos com horário.</li>
            <li><strong>Tarefas</strong> — o restante (rotinas, providências gerais).</li>
          </ul>
          <p>
            As <strong>espécies</strong> (em <strong>Espécies</strong>, só admin) são modelos de atividade com
            tempo padrão — ex.: Sentença 90min, Acórdão 120min, Análise inicial 180min. Ao casar pelo nome
            (na importação) ou ao escolher na criação, preenchem tempo e categoria. Marque uma espécie como
            <strong> &ldquo;é análise&rdquo;</strong> para que ela seja agendada de manhã.
          </p>
        </Section>

        <Section id="tarefas" icon={FilePlus} title="3. Cadastrar tarefas">
          <p>Em <strong>Tarefas → Nova tarefa</strong> você cria uma tarefa manualmente.</p>
          <ul className="ml-4 list-disc space-y-1">
            <li><strong>Espécie</strong> (opcional): preenche tempo e categoria automaticamente.</li>
            <li><strong>Categoria</strong> e <strong>estimativa</strong> definem prioridade e tempo (sempre editáveis).</li>
            <li><strong>Prazo</strong>: a data-limite. O plano nunca agenda depois do prazo.</li>
            <li><strong>Manter neste dia</strong>: para itens que só podem ser feitos na data do prazo — o plano não antecipa.</li>
            <li><strong>Recorrência</strong>: repete a tarefa (dia útil, semanal, mensal…). Tarefas de <strong>consultar/verificar</strong> (15min) já vêm sugeridas como recorrentes.</li>
          </ul>
        </Section>

        <Section id="importar" icon={Upload} title="4. Importar a agenda do Astrea (PDF)">
          <Steps
            items={[
              <>No Astrea, exporte a <strong>Lista de compromissos</strong> em PDF.</>,
              <>No app: <strong>Tarefas → Importar PDF → Pré-visualizar</strong>.</>,
              <>Revise: categoria, <strong>estimativa</strong> e prazo. Audiências/atendimentos com horário entram com <strong>🕐 horário fixo</strong>.</>,
              <>Desmarque o que não quer importar e clique em <strong>Importar</strong>.</>,
            ]}
          />
          <Tip>O leitor reconhece o Astrea, separa ação e cliente, e classifica nas 4 categorias automaticamente (análises e peças viram Prazo; audiências, Audiência; atendimentos, Evento).</Tip>
          <p className="mt-2">
            <strong>Situação (cumpridas/canceladas):</strong> o leitor também entende o status que vem no
            PDF. Atos marcados como <strong>&ldquo;Concluído&rdquo;</strong> entram já como
            <strong> Concluídas</strong>, com a <strong>data de cumprimento</strong> lida do próprio
            Astrea — somem do <strong>Plano</strong>, entram na <strong>produtividade</strong> do
            Dashboard e permanecem na <strong>Agenda real no dia do prazo</strong>. Atos
            <strong> cancelados</strong> entram como concluídos (ficam registrados, fora do plano). Na
            pré-visualização há um campo <strong>Situação</strong> por linha: confira e ajuste o status
            e a data de cumprimento antes de importar.
          </p>
        </Section>

        <Section id="atualizar" icon={RefreshCw} title="5. Atualizar a agenda (e quando sobrepor)">
          <p>Ao subir um PDF novo, o app <strong>reconhece o que já existe e preserva</strong>:</p>
          <ul className="ml-4 list-disc space-y-1">
            <li>Tarefas já cadastradas aparecem com <strong>&ldquo;↺ já existe&rdquo;</strong> e entram <strong>desmarcadas</strong> — não são alteradas.</li>
            <li>Só as <strong>novas</strong> são adicionadas. Depois, no Plano, use <strong>&ldquo;Encaixar novas&rdquo;</strong>.</li>
            <li>Precisa atualizar as existentes com os dados do PDF? Marque <strong>&ldquo;Sobrepor dados de tarefas já cadastradas&rdquo;</strong> — só então as existentes são atualizadas.</li>
          </ul>
        </Section>

        <Section id="horas" icon={Clock3} title="6. Panorama do mês (horas × trabalho)">
          <p>
            Na aba <strong>Tarefas</strong>, o <strong>Panorama do mês</strong> é calculado
            <strong> automaticamente</strong> a partir dos seus <strong>dias úteis reais</strong> e do seu
            expediente — você não precisa preencher horas nem dias na mão. Ele mostra:
          </p>
          <ul className="ml-4 list-disc space-y-1">
            <li><strong>Horas do mês</strong>: total de horas líquidas do mês (dias úteis × capacidade diária: expediente − almoço − intervalos − buffer).</li>
            <li><strong>Horas restantes</strong>: só os <strong>dias úteis que ainda faltam</strong> até o fim do mês — e o dia de <strong>hoje conta proporcional à hora atual</strong> (descarta o que já passou), para não criar &ldquo;horas livres falsas&rdquo;.</li>
            <li><strong>Trabalho total estimado</strong>: pendente + concluído.</li>
            <li><strong>Falta entregar (no mês)</strong>: tarefas pendentes com prazo até o fim do mês (inclui atrasadas).</li>
            <li><strong>Saldo livre estimado</strong> = <strong>horas restantes − falta entregar</strong>. Fica vermelho quando o que falta entregar não cabe nas horas que ainda restam no mês.</li>
          </ul>
          <p>
            <strong>Carga horária fixa:</strong> as horas do mês refletem sempre os <strong>dias úteis</strong>
            (dias de expediente − <strong>feriados nacionais</strong>). <strong>Reservar um dia ou horário</strong>
            no Plano <strong>não reduz</strong> as horas do mês — como no escritório os horários são flexíveis,
            o que você reserva é <strong>compensado em outro dia</strong>. (A reserva afeta a distribuição do
            Plano, não a sua carga do mês.)
          </p>
          <p>
            No painel <strong>&ldquo;Dias não úteis e compromissos do mês&rdquo;</strong> (na própria aba
            Tarefas) você pode <strong>inserir outros dias</strong> sem abrir o Plano:
          </p>
          <ul className="ml-4 list-disc space-y-1">
            <li><strong>Feriado municipal / ponto facultativo / recesso</strong> — marque com <strong>&ldquo;Descontar das horas do mês&rdquo;</strong> ligado: ele abate da carga horária, igual a um feriado nacional.</li>
            <li><strong>Compromisso reservando o dia inteiro</strong> — marque com o desconto <strong>desligado</strong>: bloqueia o dia para tarefas, mas <strong>não</strong> reduz a carga (é compensado).</li>
            <li>Os <strong>feriados nacionais</strong> aparecem ali como referência (automáticos). Tudo recalcula o Plano e o panorama na hora.</li>
          </ul>
          <Tip>
            O saldo responde &ldquo;com os dias úteis que ainda tenho neste mês, dá para entregar o que falta?&rdquo;
            — bem mais realista do que comparar com o mês inteiro.
          </Tip>
        </Section>

        <Section id="plano" icon={Sparkles} title="7. Gerar o plano">
          <p>Em <strong>Plano</strong>, há dois <strong>modos</strong> de definir o que planejar:</p>
          <ul className="ml-4 list-disc space-y-1">
            <li><strong>Por horizonte</strong>: escolha o <strong>início</strong> e o <strong>nº de dias</strong>.</li>
            <li><strong>Por período de tarefas</strong>: informe o <strong>intervalo de prazos</strong> que quer cumprir e em <strong>quantos dias</strong> distribuir; o app projeta a <strong>dedicação diária</strong> necessária.</li>
          </ul>
          <p>E os botões de ação:</p>
          <ul className="ml-4 list-disc space-y-1">
            <li><strong>✨ Gerar plano</strong>: distribui tudo do zero (por prazo e prioridade), reorganizando o que não está fixado.</li>
            <li><strong>➕ Encaixar novas</strong>: mantém o plano e só encaixa as tarefas novas nos vagos.</li>
            <li><strong>Limpar plano</strong>: remove as alocações não-fixas.</li>
          </ul>
          <Tip>Por padrão o plano abre no <strong>mês atual</strong>. Se houver atrasadas, o horizonte começa no <strong>dia 1</strong> para mostrá-las.</Tip>
        </Section>

        <Section id="atrasadas" icon={AlertCircle} title="8. Tarefas atrasadas">
          <ul className="ml-4 list-disc space-y-1">
            <li>Tarefas com <strong>prazo vencido</strong> aparecem no plano <strong>no dia do próprio prazo</strong> (mesmo já passado), marcadas como hora extra — para você regularizar.</li>
            <li>Quando há atrasadas, o horizonte começa no <strong>dia 1 do mês</strong> automaticamente.</li>
            <li>Um aviso na aba <strong>Tarefas</strong> e no <strong>Plano</strong> indica quantas estão pendentes. Arraste-as para outro dia ou conclua-as.</li>
          </ul>
        </Section>

        <Section id="dias" icon={CalendarX} title="9. Dias sem expediente (feriados e fim de semana)">
          <ul className="ml-4 list-disc space-y-1">
            <li><strong>Reservar dia inteiro</strong>: bloqueie um dia — ou um intervalo — para folga, viagem ou recesso. As tarefas se redistribuem.</li>
            <li><strong>Feriados nacionais</strong> já vêm bloqueados (inclusive Carnaval, Sexta-feira Santa e Corpus Christi).</li>
            <li>Precisa trabalhar num <strong>feriado, fim de semana ou dia desabilitado</strong>? Clique em <strong>&ldquo;Trabalhar neste dia&rdquo;</strong> no card — ele passa a contar com seu horário normal. Para reverter, <strong>&ldquo;Voltar para folga&rdquo;</strong>.</li>
          </ul>
        </Section>

        <Section id="arrastar" icon={Move} title="10. Arrastar e fixar tarefas">
          <ul className="ml-4 list-disc space-y-1">
            <li>No Plano, <strong>arraste</strong> um card de tarefa (pela alça ⋮⋮) para outro dia. Ela <strong>trava</strong> nesse dia e o plano recalcula.</li>
            <li>Use o ícone de <strong>📌 fixar</strong> para travar/destravar o horário de uma tarefa.</li>
          </ul>
        </Section>

        <Section id="sobrecarga" icon={AlertTriangle} title="11. Alerta de sobrecarga">
          <p>
            Se as tarefas com prazo até uma data não couberem no tempo disponível (mesmo diluindo até
            lá), o Plano mostra um <strong>aviso</strong> indicando o déficit e <strong>quantas horas/dia
            a mais</strong> seriam necessárias — para antecipar, renegociar prazo ou esticar o expediente.
          </p>
        </Section>

        <Section id="visoes" icon={LayoutGrid} title="12. Visões do plano: Cards, Timeline e Calendário">
          <ul className="ml-4 list-disc space-y-1">
            <li><strong>Cards</strong>: um cartão por dia, com barra de capacidade e as tarefas alocadas.</li>
            <li><strong>Timeline</strong>: agenda por hora; <strong>arraste para os lados</strong> para ver mais dias. A janela mostra 2h antes e 2h depois dos compromissos.</li>
            <li><strong>Calendário</strong>: visão mensal da <strong>distribuição do plano</strong> — cada tarefa aparece nos dias em que o plano a alocou (não na data do prazo). Para ver pela data real, use a aba <strong>Agenda real</strong>.</li>
          </ul>
        </Section>

        <Section id="calendario" icon={CalendarDays} title="13. Agenda real x Calendário do plano">
          <p>Há dois calendários, com propósitos diferentes — entender a diferença evita confusão:</p>
          <ul className="ml-4 list-disc space-y-1">
            <li>
              <strong>Agenda real</strong> (menu superior): mostra cada tarefa na <strong>data real que
              consta dela</strong> — o <strong>prazo</strong>. É a sua agenda como ela é, independentemente
              de para qual dia o plano resolveu antecipar a tarefa.
            </li>
            <li>
              <strong>Calendário</strong> (aba dentro de <strong>Plano</strong>): mostra a
              <strong> distribuição do plano</strong> — onde cada tarefa foi <strong>alocada</strong> para
              ser executada (pode ser antes do prazo).
            </li>
          </ul>
          <p>Em ambos:</p>
          <ul className="ml-4 list-disc space-y-1">
            <li><strong>Arraste</strong> um item para outro dia para reagendá-lo (o prazo legal é preservado).</li>
            <li><strong>Filtre</strong> por: todas · a concluir · atrasadas · concluídas. Marque concluídas no checkbox.</li>
            <li>Em <strong>Audiências</strong> e <strong>Eventos</strong>, edite o <strong>horário</strong> direto no painel do dia.</li>
          </ul>
          <Tip>
            Quer saber <em>quando algo realmente vence</em>? Use a <strong>Agenda real</strong>. Quer saber
            <em> quando vai fazer</em>? Use o <strong>Calendário</strong> dentro do Plano.
          </Tip>
        </Section>

        <Section id="editar" icon={Pencil} title="14. Editar e voltar à tela anterior">
          <p>
            Sempre que você abre uma tarefa para editar — a partir da lista, da Agenda real, do plano ou de
            um filtro (ex.: <strong>Atrasadas</strong>) — ao <strong>salvar</strong>, <strong>cancelar</strong>
            ou <strong>excluir</strong>, o app <strong>retorna exatamente para a tela e o filtro de onde você
            veio</strong>. Assim, ao editar uma atrasada, você volta para a lista de atrasadas (já atualizada,
            mostrando o que ainda falta), sem perder o contexto.
          </p>
        </Section>

        <Section id="lote" icon={CheckSquare} title="15. Edição e exclusão em lote">
          <p>Em <strong>Tarefas</strong>, marque o <strong>checkbox</strong> de uma, várias ou todas. Aparece uma barra para:</p>
          <ul className="ml-4 list-disc space-y-1">
            <li><strong>Excluir</strong> as selecionadas.</li>
            <li><strong>Editar em lote</strong>: categoria, status, prazo, estimativa e &ldquo;manter no dia&rdquo;.</li>
          </ul>
          <Tip>Cada linha tem dois quadradinhos: o primeiro <strong>seleciona</strong> (lote); o arredondado marca como <strong>concluída</strong>.</Tip>
        </Section>

        <Section id="duracoes" icon={Clock} title="16. Durações automáticas por tipo">
          <p>Na importação, o tempo é sugerido pelo tipo/espécie da tarefa:</p>
          <div className="overflow-hidden rounded-md border border-border">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-border">
                {[
                  ["Consultar / Verificar / Acompanhar", "15 min"],
                  ["Ciência", "10 min"],
                  ["Análise inicial", "180 min"],
                  ["Complemento / Análise complementar", "60 min"],
                  ["Sentença", "90 min"],
                  ["Acórdão · Recurso administrativo", "120–180 min"],
                  ["Réplica", "90 min"],
                  ["Manifestação · Contrarrazões · Proposta de acordo", "60 min"],
                  ["Audiência", "60 min"],
                ].map(([k, v]) => (
                  <tr key={k}>
                    <td className="px-3 py-1.5">{k}</td>
                    <td className="px-3 py-1.5 text-right font-medium tabular-nums">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Tip>Pode ajustar o tempo de qualquer tarefa na importação, na edição individual ou em lote.</Tip>
        </Section>

        <Section id="exportar" icon={Download} title="17. Exportar o plano">
          <p>No Plano, em &ldquo;Exportar plano atual&rdquo;, baixe em <strong>Word (.docx)</strong>, <strong>HTML</strong> (pronto para imprimir) ou <strong>Texto</strong> (para colar em e-mail).</p>
        </Section>

        <Section id="equipes" icon={Users2} title="18. Equipes (administrador)">
          <p>Em <strong>Usuários</strong>, agrupe colaboradores em <strong>equipes</strong> para comparar a produtividade entre os membros de um mesmo grupo:</p>
          <ul className="ml-4 list-disc space-y-1">
            <li>Crie equipes (ex.: <em>Cível</em>, <em>Previdenciário</em>) e <strong>atribua cada pessoa</strong> a uma equipe pelo seletor na ficha do usuário.</li>
            <li>No <strong>Dashboard</strong>, use o filtro <strong>Equipe</strong> para restringir todas as visões (KPIs, gráficos e o comparativo) apenas aos membros daquela equipe.</li>
            <li>Excluir uma equipe não apaga ninguém — os membros apenas ficam &ldquo;sem equipe&rdquo;.</li>
          </ul>
        </Section>

        <Section id="dashboard" icon={BarChart3} title="19. Dashboard e comparativos (administrador)">
          <ul className="ml-4 list-disc space-y-1">
            <li><strong>Produtividade</strong>: tarefas concluídas (ou pendentes) por dia, categoria e espécie, no período escolhido. Filtre por <strong>equipe</strong>, usuário, categoria e espécie.</li>
            <li><strong>Comparar colaboradores</strong>: selecione as pessoas e compare o rendimento em <strong>gráfico de linhas</strong> (evolução acumulada/diária) e <strong>barras</strong> (totais). <strong>Passe o mouse</strong> sobre o gráfico para ver o número que cada pessoa produziu naquele dia.</li>
            <li><strong>Dias sem entrega</strong>: no modo &ldquo;produzido&rdquo; (concluídas), o comparativo aponta, por colaborador, os dias em que a equipe produziu mas a pessoa não concluiu nada — fins de semana e feriados (em que ninguém trabalhou) não entram na conta.</li>
            <li><strong>Tempo além do padrão</strong> (só admin): quanto cada um demorou a mais (ou a menos) que o tempo padrão da atividade.</li>
          </ul>
        </Section>

        <Section id="usuarios" icon={Users} title="20. Usuários (administrador)">
          <p>Visível só para administradores, em <strong>Usuários</strong>:</p>
          <ul className="ml-4 list-disc space-y-1">
            <li><strong>Adicionar</strong> usuários, <strong>redefinir senha</strong>, <strong>tornar/remover admin</strong>, <strong>atribuir equipe</strong> e <strong>excluir</strong>.</li>
            <li><strong>&ldquo;Ver agenda&rdquo;</strong>: abre a agenda de qualquer pessoa; uma faixa indica de quem é, com &ldquo;Voltar para a minha agenda&rdquo;.</li>
          </ul>
        </Section>

        <Section id="fluxo" icon={Lightbulb} title="21. Fluxo recomendado do dia a dia">
          <Steps
            items={[
              <>Uma vez: configure o <strong>expediente</strong> em Configurações e cadastre as <strong>espécies</strong>.</>,
              <>Informe as <strong>horas do mês</strong> na aba Tarefas.</>,
              <>Importe a agenda do Astrea pelo <strong>PDF</strong> e revise as estimativas.</>,
              <>Clique em <strong>Gerar plano</strong> e siga sua rotina, marcando tarefas como concluídas.</>,
              <>Saiu PDF novo? Importe (só as novas entram) e clique em <strong>Encaixar novas</strong>.</>,
              <>De olho nos avisos de <strong>atrasadas</strong> e <strong>sobrecarga</strong> para reorganizar a tempo.</>,
            ]}
          />
        </Section>
      </div>

      <p className="mt-8 text-center text-xs text-muted-foreground">
        Dúvida ou sugestão? Fale com o administrador do escritório. ·{" "}
        <Link href="/tarefas" className="text-primary hover:underline">
          Voltar para Tarefas
        </Link>
      </p>
    </main>
  );
}
