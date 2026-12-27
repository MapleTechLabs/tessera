import ImageIO
import SwiftUI

/// A picture ready to be drawn.
enum Picture: Sendable {
    case bitmap(CGImage)
    case drawing(Drawing)

    /// Its own size, a point to each of its pixels as on the web.
    var size: CGSize {
        switch self {
        case .bitmap(let image): CGSize(width: image.width, height: image.height)
        case .drawing(let drawing): drawing.size
        }
    }

    init?(_ data: Data) {
        let start = String(decoding: data.prefix(512), as: UTF8.self)
        if start.contains("<svg") || start.contains("<?xml") {
            guard let drawing = Drawing(data) else { return nil }
            self = .drawing(drawing)
        } else {
            guard let image = Picture.pixels(data) else { return nil }
            self = .bitmap(image)
        }
    }

    /// Everything unpacked and turned the right way up. SwiftUI would unpack an image of ImageIO again for itself.
    private static func pixels(_ data: Data) -> CGImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let facts = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let width = facts[kCGImagePropertyPixelWidth] as? Int, let height = facts[kCGImagePropertyPixelHeight] as? Int
        else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: max(width, height),
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        let own = image.colorSpace.flatMap { $0.model == .rgb && $0.supportsOutput ? $0 : nil }
        guard let space = own ?? CGColorSpace(name: CGColorSpace.sRGB),
              let context = CGContext(
                data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: 0, space: space,
                bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
              )
        else { return nil }
        context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
        return context.makeImage()
    }

    /// The picture in a `data:` address, which has to say that it is one.
    init?(inline address: String) {
        guard address.hasPrefix("data:image/"), let comma = address.firstIndex(of: ",") else { return nil }
        let content = String(address[address.index(after: comma)...])
        let isBase64 = address[..<comma].hasSuffix(";base64")
        let plain = content.removingPercentEncoding ?? content
        guard let data = isBase64 ? Data(base64Encoded: plain, options: .ignoreUnknownCharacters) : Data(plain.utf8)
        else { return nil }
        self.init(data)
    }
}

/// Downloads pictures once and keeps the ones it has room for.
actor Pictures {
    static let shared = Pictures()

    private final class Kept {
        /// None for an inline one that cannot be read.
        let picture: Picture?
        init(_ picture: Picture?) { self.picture = picture }
    }

    /// `NSCache` may be used from any thread.
    nonisolated(unsafe) private static let ready: NSCache<NSString, Kept> = {
        let cache = NSCache<NSString, Kept>()
        cache.totalCostLimit = 160 << 20
        return cache
    }()

    private let session: URLSession = {
        let configuration = URLSessionConfiguration.default
        configuration.urlCache = URLCache(memoryCapacity: 16 << 20, diskCapacity: 400 << 20)
        configuration.httpMaximumConnectionsPerHost = 8
        return URLSession(configuration: configuration)
    }()
    private var loading: [String: Task<Picture?, Never>] = [:]
    /// Few at a time, and on threads of its own: the system's decoders wait for free threads, and with a page of
    /// pictures at once there would be none left.
    private static let unpacking: OperationQueue = {
        let queue = OperationQueue()
        queue.name = "Tessera pictures"
        queue.qualityOfService = .userInitiated
        queue.maxConcurrentOperationCount = 2
        return queue
    }()

    /// The longest inline address that is read while drawing. It takes about a millisecond.
    private static let short = 32 << 10

    /// A picture that needs no waiting, so one seen before does not flash. Small inline ones always are.
    nonisolated static func ready(_ address: String) -> Picture? {
        if let kept = ready.object(forKey: address as NSString) { return kept.picture }
        guard address.hasPrefix("data:"), address.utf8.count <= short else { return nil }
        let picture = Picture(inline: address)
        keep(picture, address)
        return picture
    }

    /// One written into its address, which is there from the start. Others come later, and are faded in.
    nonisolated static func inline(_ address: String) -> Picture? { address.hasPrefix("data:") ? ready(address) : nil }

    private nonisolated static func keep(_ picture: Picture?, _ address: String) {
        let cost = if case .bitmap(let image) = picture { image.bytesPerRow * image.height } else { 4096 }
        ready.setObject(Kept(picture), forKey: address as NSString, cost: cost)
    }

    func picture(_ address: String) async -> Picture? {
        if let ready = Pictures.ready(address) { return ready }
        if let task = loading[address] { return await task.value }
        let isInline = address.hasPrefix("data:")
        // One that is kept and still not ready cannot be read.
        if isInline, Pictures.ready.object(forKey: address as NSString) != nil { return nil }
        let url = isInline ? nil : URL(string: address)
        let (session, unpacking) = (session, Pictures.unpacking)
        let task = Task.detached(priority: .userInitiated) { () -> Picture? in
            if isInline {
                return await withCheckedContinuation { done in
                    unpacking.addOperation { done.resume(returning: Picture(inline: address)) }
                }
            }
            guard let url, let (data, response) = try? await session.data(from: url),
                  (response as? HTTPURLResponse).map({ 200..<300 ~= $0.statusCode }) ?? true
            else { return nil }
            return await withCheckedContinuation { done in
                unpacking.addOperation { done.resume(returning: Picture(data)) }
            }
        }
        loading[address] = task
        let picture = await task.value
        loading[address] = nil
        if picture != nil || isInline { Pictures.keep(picture, address) }
        return picture
    }
}

/// A picture by its address: a web address, a file, or a `data:` one. It is faded in when it had to be loaded.
///
/// It is loaded once it comes within a screen or two of what one sees, as browsers do.
///
/// Given only a width or a height it keeps its shape, and given neither it is as large as the picture.
public struct TesseraPicture<Missing: View>: View {
    private let address: String
    private let fit: TesseraStyle.ImageFit
    private let position: UnitPoint
    private let isTemplate: Bool
    private let missing: Missing
    @State private var loaded: (address: String, picture: Picture?)?
    @State private var isNear = false

    /// `isTemplate` draws all of it in the foreground colour. `missing` stands in for one that is not there.
    public init(
        _ address: String, fit: TesseraStyle.ImageFit = .contain, position: UnitPoint = .center, isTemplate: Bool = false,
        @ViewBuilder missing: () -> Missing
    ) {
        (self.address, self.fit, self.position, self.isTemplate) = (address, fit, position, isTemplate)
        self.missing = missing()
    }

    public var body: some View {
        let found = loaded?.address == address ? loaded?.picture : nil
        let picture = found ?? Pictures.ready(address)
        PictureFrame(size: picture?.size) {
            if let picture {
                Fitted(size: picture.size, fit: fit, position: position) { drawn(picture) }.clipped().transition(.opacity)
            } else if loaded?.address == address {
                missing
            } else {
                Color.clear
            }
        }
        .onGeometryChange(for: Bool.self) { [isNear] geometry in
            isNear || PictureFrame.isNear(geometry.frame(in: .global))
        } action: { isNear = $0 }
        .task(id: isNear ? address : nil) {
            guard isNear else { return }
            // It arrived while this was off screen, and nothing else would draw it now.
            if let ready = Pictures.ready(address) { return loaded = (address, ready) }
            let picture = await Pictures.shared.picture(address)
            guard !Task.isCancelled else { return }
            withAnimation(.easeOut(duration: 0.2)) { loaded = (address, picture) }
        }
    }

    @ViewBuilder private func drawn(_ picture: Picture) -> some View {
        switch picture {
        case .bitmap(let image):
            Image(decorative: image, scale: 1).renderingMode(isTemplate ? .template : .original).resizable()
        case .drawing(let drawing):
            DrawingView(drawing: drawing, isTemplate: isTemplate)
        }
    }
}

extension TesseraPicture where Missing == EmptyView {
    public init(
        _ address: String, fit: TesseraStyle.ImageFit = .contain, position: UnitPoint = .center, isTemplate: Bool = false
    ) {
        self.init(address, fit: fit, position: position, isTemplate: isTemplate) { EmptyView() }
    }
}

/// The size of a picture: what it is offered, and what its shape makes of the rest.
struct PictureFrame: Layout {
    let size: CGSize?

    /// The largest screen there is, and a good way around it.
    static func isNear(_ frame: CGRect) -> Bool {
        frame.maxX > -1000 && frame.minX < 4000 && frame.maxY > -1000 && frame.minY < 3000
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        PictureFrame.size(size ?? .zero, width: proposal.width, height: proposal.height)
    }

    static func size(_ own: CGSize, width: CGFloat?, height: CGFloat?) -> CGSize {
        let ratio = own.height > 0 ? own.width / own.height : nil
        let width = width.flatMap { $0.isFinite && $0 > 0 ? $0 : nil }
        let height = height.flatMap { $0.isFinite ? $0 : nil }
        return CGSize(
            width: width ?? height.flatMap { height in ratio.map { height * $0 } } ?? own.width,
            height: height ?? width.flatMap { width in ratio.map { width / $0 } } ?? own.height
        )
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for view in subviews { view.place(at: bounds.origin, proposal: ProposedViewSize(bounds.size)) }
    }
}

/// `object-fit` and `object-position`.
private struct Fitted: Layout {
    let size: CGSize
    let fit: TesseraStyle.ImageFit
    let position: UnitPoint

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        proposal.replacingUnspecifiedDimensions(by: size)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard size.width > 0, size.height > 0 else { return }
        let drawn = fit.frame(size, position, in: bounds)
        for view in subviews { view.place(at: drawn.origin, proposal: ProposedViewSize(drawn.size)) }
    }
}

extension TesseraStyle.ImageFit {
    /// Where a picture goes in a frame.
    func frame(_ size: CGSize, _ position: UnitPoint, in frame: CGRect) -> CGRect {
        let across = frame.width / size.width, down = frame.height / size.height
        let drawn = switch self {
        case .fill: frame.size
        case .none: size
        case .cover: CGSize(width: size.width * max(across, down), height: size.height * max(across, down))
        case .contain: CGSize(width: size.width * min(across, down), height: size.height * min(across, down))
        }
        return CGRect(
            x: frame.minX + (frame.width - drawn.width) * position.x,
            y: frame.minY + (frame.height - drawn.height) * position.y, width: drawn.width, height: drawn.height
        )
    }
}

/// `ts:image`.
struct PictureView: View {
    let node: TesseraNode
    private let resolver = TesseraResolver()
    private let flattener = Flattener()
    @State private var isHovered = false

    init(node: TesseraNode) { self.node = node }

    var body: some View {
        let _ = node.host?.onDraw?(node.id)
        let element = resolver.element(node, states: isHovered ? .hover : [])
        let style = element.style
        if style.isHidden == true {
            EmptyView()
        } else if let flat = flattener.view(element) {
            flat.zIndex(style.depth).stylePlacement(style.placement)
        } else {
            let isTemplate = node.flag("template")
            let name = node.string("alt")
            TesseraPicture(
                node.string("src"), fit: style.imageFit ?? (isTemplate ? .contain : .fill),
                position: style.imagePosition ?? (isTemplate ? .topLeading : .center), isTemplate: isTemplate
            )
            .foregroundStyle(element.textStyle.color?.color ?? .primary)
            .padding(style.arrangement.inset)
            // A picture is cut to the corners of its element, as content of its own is on the web.
            .clipShape(style.corners.shape)
            .accessibilityElement()
            .accessibilityLabel(Text(verbatim: name))
            .accessibilityAddTraits(.isImage)
            .accessibilityHidden(name.isEmpty)
            .allowsHitTesting(!element.ignoresTouches)
            .modifier(Standing(element: element, isHovered: $isHovered))
        }
    }
}
