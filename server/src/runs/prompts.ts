import { agentPath } from '../tasks/images.ts'
import { agentOf } from '../agents/catalog.ts'
import { driverFor } from '../agents/drivers.ts'
import type { AgentKind, Member, Project, ProjectRepo, Task, TaskImage } from '../types.ts'

// WHAT THE AGENT IS TOLD
//
// The first run of a task gets the task and the rules; a later run gets
// what you said about the last one, in the same conversation. Either is
// told when a base branch has moved on under the task's own.

/** A repository whose base branch has new commits since the task's workspace last saw it. */
export type BaseMove = ProjectRepo & { commits: number }

function baseMoved(moves: BaseMove[]) {
  if (moves.length === 0) return ''
  const which = moves
    .map((m) => `- ${m.base} of ${m.repo} (./${m.dir}): ${m.commits === 1 ? '1 new commit' : `${m.commits} new commits`}, now at origin/${m.base}`)
    .join('\n')
  return `\n\nSince your branch was last brought up to date, the branch your work goes into has moved on:
${which}
Before anything else, bring your branch up to date: merge origin/${moves.length === 1 ? moves[0]!.base : '<base>'} into it, resolve any conflicts so that both its changes and yours are kept, check that it still works, and commit the merge. Merge, do not rebase: your branch may already be on GitHub, and it is never force-pushed.`
}

function pictures(images: TaskImage[], which: string, agent: AgentKind) {
  if (images.length === 0) return ''
  const list = images.map((i) => `- ${agentPath(i)} (${i.name})`).join('\n')
  return `\n\n${which}, to look at ${driverFor(agent).lookAtPictures}:\n${list}`
}

/**
 * A task that was worked on before, in a conversation this run cannot carry
 * on — another machine had it, or another kind of agent — starts afresh,
 * but on top of what was done.
 */
function carriedOver(task: Task) {
  if (task.runs <= 1) return ''
  const reply = task.reply?.comment
    ? `\n\nAbout that earlier work, the person who gave you the task says:\n\n${task.reply.comment}`
    : ''
  return `\n\nThis task was worked on before, by another agent or on another machine. Whatever of that work was committed is already on your branch: look at it first, and carry on from there.${reply}`
}

export function firstPrompt(task: Task, project: Project, member: Member, moves: BaseMove[] = []) {
  const repos = project.repos
  const where =
    repos.length === 0
      ? 'You have an empty working directory. Nothing you write in it is kept: your final message is the whole result.'
      : repos.length === 1
        ? `The repository ${repos[0]!.repo} is checked out in ./${repos[0]!.dir}, on the branch ${task.branch}, which was made for this task from ${repos[0]!.base}.`
        : `These repositories are checked out side by side in the current directory, each on the branch ${task.branch}, which was made for this task:\n${repos
            .map((r) => `- ./${r.dir} is ${r.repo} (from ${r.base})`)
            .join('\n')}\nChange whichever of them the task needs, and leave the others as they are.`

  const git =
    repos.length === 0
      ? ''
      : `
- Commit your work to the branch you are on, with clear messages. Anything left uncommitted is lost.
- Do not push, do not switch branches and do not touch the git remotes. After you finish, the branch is pushed and a pull request opened for you, in each repository you committed to.
- You have no access to GitHub and no credentials of any kind. Do not look for any.`

  return `You are ${member.name}, a member of a small software team. You are working on your own: nobody is watching while you run, and nobody can answer you until you finish.

Your task (${task.id}): ${task.title}${task.description.trim() ? `\n\n${task.description.trim()}` : ''}${pictures(task.images, task.images.length === 1 ? 'A picture goes with the task' : 'Pictures go with the task', agentOf(member))}

${where}${carriedOver(task)}${baseMoved(moves)}

How to work:
- Do what the task asks, and check your work the way the repository checks things (its tests, its linter, its build) where that is practical.${git}
- ${SHOTS}
- If you cannot go on without an answer from the person who gave you the task, stop and ask, rather than guess at something that matters. Small decisions are yours to make: make them and say what you chose.

${ENDING}`
}

// see "The agent's pictures" in tasks/images.ts, and remote/task-shots.sh
const SHOTS = `When a picture would show the result better than words — a screenshot of a screen you changed, say — save it in /shots (PNG, JPEG, GIF or WebP; a name of letters, digits, dots, dashes and underscores; up to 10 MB each and 10 in all) and show it in your final message as ![what it shows](/shots/<name>). It goes with your message to the person reviewing your work, and into the pull request if there is one. /shots is kept from run to run: remove what no longer applies. Never commit such pictures to a repository just to show them.`

const ENDING = `When you finish, your final message must begin with one of these two lines, alone on its line:
STATUS: done
STATUS: question
After "STATUS: done", write for the person who will review the work: what you changed and why, how you checked it, and what they should look at closely. After "STATUS: question", ask your question, with what you have found out so far. They read only this final message, so it has to stand on its own.`

export function nextPrompt(task: Task, agent: AgentKind, moves: BaseMove[] = []) {
  const reply = task.reply
  const said =
    reply?.to === 'question'
      ? `Here is the answer to your question:\n\n${reply.comment}`
      : reply?.to === 'review' && reply.comment
        ? `The person who gave you this task read your work and sent it back with this comment:\n\n${reply.comment}`
        : `Your last run on this task stopped before it was finished${task.error ? ` (${task.error})` : ''}.${reply?.comment ? `\n\nThe person who gave you the task adds:\n\n${reply.comment}` : ''}\n\nLook at the state of the workspace first, then carry on from where it was left.`
  const added = task.images.filter((i) => !i.sent)
  return `${said}${pictures(added, added.length === 1 ? 'A picture has been added to the task since' : 'Pictures have been added to the task since', agent)}${baseMoved(moves)}\n\nThe same rules as before apply. ${ENDING}`
}
