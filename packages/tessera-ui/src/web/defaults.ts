/** Standard web renderers. Import individual primitives for a smaller host. */
import { primitivesWeb } from "@mapletechlabs/tessera/web/defaults"
import { primitive as avatar } from "./primitives/content/avatar.ts"
import { primitive as avatarStack } from "./primitives/content/avatarStack.ts"
import { primitive as badge } from "./primitives/content/badge.ts"
import { primitive as banner } from "./primitives/content/banner.ts"
import { primitive as channelIcon } from "./primitives/content/channelIcon.ts"
import { primitive as chart } from "./primitives/content/chart.ts"
import { primitive as heading } from "./primitives/content/heading.ts"
import { primitive as heatmap } from "./primitives/content/heatmap.ts"
import { primitive as icon } from "./primitives/content/icon.ts"
import { primitive as iconTile } from "./primitives/content/iconTile.ts"
import { primitive as image } from "./primitives/content/image.ts"
import { primitive as peopleStrip } from "./primitives/content/peopleStrip.ts"
import { primitive as progress } from "./primitives/content/progress.ts"
import { primitive as statTile } from "./primitives/content/statTile.ts"
import { primitive as text } from "./primitives/content/text.ts"
import { primitive as button } from "./primitives/controls/button.ts"
import { primitive as choiceGroup } from "./primitives/controls/choiceGroup.ts"
import { primitive as datePicker } from "./primitives/controls/datePicker.ts"
import { primitive as dropZone } from "./primitives/controls/dropZone.ts"
import { primitive as link } from "./primitives/controls/link.ts"
import { primitive as searchField } from "./primitives/controls/searchField.ts"
import { primitive as select } from "./primitives/controls/select.ts"
import { primitive as slider } from "./primitives/controls/slider.ts"
import { primitive as textArea } from "./primitives/controls/textArea.ts"
import { primitive as textField } from "./primitives/controls/textField.ts"
import { primitive as toggle } from "./primitives/controls/toggle.ts"
import { primitive as divider } from "./primitives/layout/divider.ts"
import { primitive as ext } from "@mapletechlabs/tessera/web/primitives/layout/ext"
import { primitive as frame } from "./primitives/layout/frame.ts"
import { primitive as grid } from "./primitives/layout/grid.ts"
import { primitive as scroll } from "./primitives/layout/scroll.ts"
import { primitive as slot } from "@mapletechlabs/tessera/web/primitives/layout/slot"
import { primitive as spacer } from "./primitives/layout/spacer.ts"
import { primitive as stack } from "./primitives/layout/stack.ts"
import { primitive as list } from "./primitives/list/list.ts"
import { primitive as listDivider } from "./primitives/list/listDivider.ts"
import { primitive as table } from "./primitives/list/table.ts"
import { primitive as tableCell } from "./primitives/list/tableCell.ts"
import { primitive as tableRow } from "./primitives/list/tableRow.ts"
import { primitive as commandPalette } from "./primitives/overlays/commandPalette.ts"
import { primitive as contextMenu } from "./primitives/overlays/contextMenu.ts"
import { primitive as dialog } from "./primitives/overlays/dialog.ts"
import { primitive as emojiPicker } from "./primitives/overlays/emojiPicker.ts"
import { primitive as lightbox } from "./primitives/overlays/lightbox.ts"
import { primitive as menu } from "./primitives/overlays/menu.ts"
import { primitive as popover } from "./primitives/overlays/popover.ts"
import { primitive as sheet } from "./primitives/overlays/sheet.ts"
import { primitive as toast } from "./primitives/overlays/toast.ts"
import { primitive as tooltip } from "./primitives/overlays/tooltip.ts"
import { primitive as action } from "./primitives/structure/action.ts"
import { primitive as actionBar } from "./primitives/structure/actionBar.ts"
import { primitive as disclosure } from "./primitives/structure/disclosure.ts"
import { primitive as item } from "./primitives/structure/item.ts"
import { primitive as navigation } from "./primitives/structure/navigation.ts"
import { primitive as property } from "./primitives/structure/property.ts"
import { primitive as screen } from "./primitives/structure/screen.ts"
import { primitive as section } from "./primitives/structure/section.ts"
import { primitive as splitView } from "./primitives/structure/splitView.ts"
import { primitive as stepper } from "./primitives/structure/stepper.ts"
import { primitive as tabBar } from "./primitives/structure/tabBar.ts"

export const primitives = [
	...primitivesWeb.filter(({ key }) => key !== "text" && key !== "image"),
	avatar,
	avatarStack,
	badge,
	banner,
	channelIcon,
	chart,
	heading,
	heatmap,
	icon,
	iconTile,
	image,
	peopleStrip,
	progress,
	statTile,
	text,
	button,
	choiceGroup,
	datePicker,
	dropZone,
	link,
	searchField,
	select,
	slider,
	textArea,
	textField,
	toggle,
	divider,
	ext,
	frame,
	grid,
	scroll,
	slot,
	spacer,
	stack,
	list,
	listDivider,
	table,
	tableCell,
	tableRow,
	commandPalette,
	contextMenu,
	dialog,
	emojiPicker,
	lightbox,
	menu,
	popover,
	sheet,
	toast,
	tooltip,
	action,
	actionBar,
	disclosure,
	item,
	navigation,
	property,
	screen,
	section,
	splitView,
	stepper,
	tabBar,
] as const
