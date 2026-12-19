import type { AnyRecipe } from "@mapletechlabs/tessera/style/schema"
import type { TesseraTokenNames } from "../tokens.ts"
import { action } from "./action.ts"
import { actionBar } from "./actionBar.ts"
import { attachmentGrid } from "./attachmentGrid.ts"
import { avatar } from "./avatar.ts"
import { avatarStack } from "./avatarStack.ts"
import { badge } from "./badge.ts"
import { banner } from "./banner.ts"
import { button } from "./button.ts"
import { callStage } from "./callStage.ts"
import { callTile } from "./callTile.ts"
import { channelIcon } from "./channelIcon.ts"
import { chart } from "./chart.ts"
import { choiceGroup } from "./choiceGroup.ts"
import { codeBlock } from "./codeBlock.ts"
import { commandPalette } from "./commandPalette.ts"
import { composer } from "./composer.ts"
import { contextMenu } from "./contextMenu.ts"
import { datePicker } from "./datePicker.ts"
import { dialog } from "./dialog.ts"
import { disclosure } from "./disclosure.ts"
import { divider } from "./divider.ts"
import { dropZone } from "./dropZone.ts"
import { embed } from "./embed.ts"
import { emojiPicker } from "./emojiPicker.ts"
import { emptyState } from "./emptyState.ts"
import { ext } from "./ext.ts"
import { frame } from "./frame.ts"
import { grid } from "./grid.ts"
import { heading } from "./heading.ts"
import { heatmap } from "./heatmap.ts"
import { iconTile } from "./iconTile.ts"
import { image } from "./image.ts"
import { item } from "./item.ts"
import { lightbox } from "./lightbox.ts"
import { link } from "./link.ts"
import { list } from "./list.ts"
import { listDivider } from "./listDivider.ts"
import { menu } from "./menu.ts"
import { message } from "./message.ts"
import { navigation } from "./navigation.ts"
import { peopleStrip } from "./peopleStrip.ts"
import { popover } from "./popover.ts"
import { progress } from "./progress.ts"
import { property } from "./property.ts"
import { reactionBar } from "./reactionBar.ts"
import { richText } from "./richText.ts"
import { screen } from "./screen.ts"
import { scroll } from "./scroll.ts"
import { searchField } from "./searchField.ts"
import { section } from "./section.ts"
import { select } from "./select.ts"
import { sheet } from "./sheet.ts"
import { slider } from "./slider.ts"
import { spacer } from "./spacer.ts"
import { splitView } from "./splitView.ts"
import { stack } from "./stack.ts"
import { statTile } from "./statTile.ts"
import { stepper } from "./stepper.ts"
import { tabBar } from "./tabBar.ts"
import { table } from "./table.ts"
import { tableCell } from "./tableCell.ts"
import { tableRow } from "./tableRow.ts"
import { text } from "./text.ts"
import { textArea } from "./textArea.ts"
import { textField } from "./textField.ts"
import { toast } from "./toast.ts"
import { toggle } from "./toggle.ts"
import { tooltip } from "./tooltip.ts"
import { typingIndicator } from "./typingIndicator.ts"

/** Static imports work in bundlers and in both apps’ code generators. */
export const recipeMap = {
	action,
	actionBar,
	attachmentGrid,
	avatar,
	avatarStack,
	badge,
	banner,
	button,
	callStage,
	callTile,
	channelIcon,
	chart,
	choiceGroup,
	codeBlock,
	commandPalette,
	composer,
	contextMenu,
	datePicker,
	dialog,
	disclosure,
	divider,
	dropZone,
	embed,
	emojiPicker,
	emptyState,
	ext,
	frame,
	grid,
	heading,
	heatmap,
	iconTile,
	image,
	item,
	lightbox,
	link,
	list,
	listDivider,
	menu,
	message,
	navigation,
	peopleStrip,
	popover,
	progress,
	property,
	reactionBar,
	richText,
	screen,
	scroll,
	searchField,
	section,
	select,
	sheet,
	slider,
	spacer,
	splitView,
	stack,
	statTile,
	stepper,
	tabBar,
	table,
	tableCell,
	tableRow,
	text,
	textArea,
	textField,
	toast,
	toggle,
	tooltip,
	typingIndicator,
} as const

export const recipes: ReadonlyArray<AnyRecipe<TesseraTokenNames>> = Object.values(recipeMap)
