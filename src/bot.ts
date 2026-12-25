import dotenv from 'dotenv';
import { ActivityType, Client, EmbedBuilder, Events, GatewayIntentBits } from 'discord.js';
import { GameDig, QueryResult } from 'gamedig';

dotenv.config({ quiet: true });

const bot = new Client({
	intents: [
		GatewayIntentBits.GuildMembers,
		GatewayIntentBits.GuildMessages,
		GatewayIntentBits.GuildPresences,
		GatewayIntentBits.Guilds,
	],
});

// Login to Discord API and wait until the client is fully populated
const ready = new Promise<Client<true>>((resolve) => bot.once(Events.ClientReady, resolve));
await bot.login(process.env.token);
const client = await ready;
console.log('Bot started');

// Check if we've already registered the command
const commands = await client.application.commands.fetch();
const command = commands.find((c) => c.name === 'players');
if (command) {
	console.log(`Command \`/players\` already exists with id: ${command.id}`);
} else {
	// Register the command
	await client.application.commands.create({
		name: 'players',
		description: 'Displays the number of players on the server.',
	});
	console.log('Command created!');
}

// Fetch the guilds we're in
const guilds = await client.guilds.fetch();

// Loop through each guild and check if we've already registered the role
guilds.forEach(async (partialGuild) => {
	const guild = await partialGuild.fetch();
	const roles = await guild.roles.fetch();
	let role = roles.find((r) => r.name === 'Playing Minecraft');
	if (role) {
		console.log(`Role \`Playing Minecraft\` already exists with id: ${role.id}`);
	} else {
		// Create the role
		role = await guild.roles.create({ name: 'Playing Minecraft' });
		console.log(`Role \`Playing Minecraft\` created with id: ${role.id}`);
	}
});

client.on(Events.InteractionCreate, async (interaction) => {
	console.log(`Interaction created: ${interaction.id}`);
	if (!interaction.isChatInputCommand()) return;
	console.log(`${interaction.user.username} ran the command \`/${interaction.commandName}\``);

	if (interaction.commandName === 'players') {
		// Querying can take longer than the 3 seconds Discord allows for a first reply
		await interaction.deferReply();

		let state: QueryResult;
		try {
			state = await queryServer();
		} catch (error) {
			console.log(error);
			return interaction.editReply('Could not connect to the server.');
		}

		if (state.numplayers === 0) {
			return interaction.editReply('There are no players online.');
		} else {
			return interaction.editReply({ embeds: [generateEmbed(state)] });
		}
	}
});

client.on(Events.PresenceUpdate, async (o, newPresence) => {
	// Get the id for the Playing Minecraft role
	const roles = await newPresence?.guild?.roles.fetch();
	const role = roles?.find((r) => r.name === 'Playing Minecraft');

	// Check if the user is playing Minecraft
	if (
		newPresence.activities.length === 0 ||
		!newPresence.activities.find((a) => a.type === ActivityType.Playing) ||
		!newPresence.activities.find((a) => a.name.toLowerCase().includes('minecraft'))
	) {
		if (role) newPresence?.member?.roles.remove(role.id);
	} else {
		if (role) newPresence?.member?.roles.add(role.id);
	}
});

// Update our presence when the bot first starts
updatePresence();

// Update it again on every interval (30 seconds by default)
setInterval(updatePresence, Number(process.env.delay) || 30000);

// Query the Minecraft server
function queryServer() {
	return GameDig.query({ type: 'minecraft', host: String(process.env.ip) });
}

// Update the presence of the bot
async function updatePresence() {
	let state: QueryResult;
	try {
		state = await queryServer();
	} catch (error) {
		// Keep the last known presence and try again on the next interval
		console.log('Could not query the Minecraft server, presence was not updated.', error);
		return;
	}

	client.user.setPresence({
		activities: [
			{
				name: `${state.numplayers} / ${state.maxplayers} online`,
				type: ActivityType.Watching,
			},
		],
	});
}

// Generate an embed with the player list
function generateEmbed(state: QueryResult) {
	// Servers can hide player names, and Discord rejects empty descriptions
	const playerText = state.players
		.filter((player) => player.name)
		.map((player) => `• ${player.name}`)
		.join('\n');

	return new EmbedBuilder()
		.setColor('#5cb85c')
		.setTitle('mc.compatibilityissues.com')
		.setURL('https://map.compatibilityissues.com')
		.setDescription(playerText || null)
		.setFooter({ text: `Who's playing?` })
		.setTimestamp(new Date())
		.setAuthor({
			name: `Online Players ${state.numplayers} / ${state.maxplayers}`,
			iconURL: client.user.displayAvatarURL({ extension: 'png' }),
		});
}
