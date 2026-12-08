import com.android.build.api.variant.ApplicationAndroidComponentsExtension
import com.github.jk1.license.LicenseReportExtension
import com.github.jk1.license.LicenseReportPlugin
import com.github.jk1.license.render.TextReportRenderer

buildscript {
    repositories {
        gradlePluginPortal()
    }
    dependencies {
        classpath("com.github.jk1:gradle-license-report:3.1.6")
    }
}

apply<LicenseReportPlugin>()

abstract class PrepareThirdPartyNotices : DefaultTask() {
    @get:InputFiles
    abstract val notices: ConfigurableFileCollection

    @get:OutputDirectory
    abstract val outputDirectory: DirectoryProperty

    @TaskAction
    fun copyNotices() {
        val destination = outputDirectory.dir("legal").get().asFile
        destination.deleteRecursively()
        if (!destination.mkdirs()) throw GradleException("Cannot create $destination")
        notices.forEach { notice ->
            if (!notice.isFile) throw GradleException("${notice.name} is missing. Generate the third-party notices before packaging.")
            notice.copyTo(destination.resolve(notice.name))
        }
    }
}

val androidNoticesName = "THIRD_PARTY_NOTICES_ANDROID.txt"
val androidNoticesDirectory = layout.buildDirectory.dir("reports/third-party-notices")

configure<LicenseReportExtension> {
    outputDir = androidNoticesDirectory.get().asFile.absolutePath
    renderers = arrayOf(TextReportRenderer(androidNoticesName))
}

afterEvaluate {
    val releaseClasspaths = project.configurations.names
        .filter { it == "releaseRuntimeClasspath" || it.endsWith("ReleaseRuntimeClasspath") }
    configure<LicenseReportExtension> {
        configurations = releaseClasspaths.toTypedArray()
    }
}

val prepareThirdPartyNotices = tasks.register<PrepareThirdPartyNotices>("prepareThirdPartyNotices") {
    dependsOn("generateLicenseReport")
    notices.from(
        rootProject.layout.projectDirectory.file("../../../../../THIRD_PARTY_NOTICES.md"),
        androidNoticesDirectory.map { it.file(androidNoticesName) },
    )
    outputDirectory.set(layout.buildDirectory.dir("generated/third-party-notices"))
}

val androidComponents = extensions.getByType<ApplicationAndroidComponentsExtension>()
androidComponents.onVariants(androidComponents.selector().withBuildType("release")) { variant ->
    variant.sources.assets?.addGeneratedSourceDirectory(prepareThirdPartyNotices, PrepareThirdPartyNotices::outputDirectory)
}
